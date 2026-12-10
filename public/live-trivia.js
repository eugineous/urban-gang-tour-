(() => {
  const byId = id => document.getElementById(id);
  const codeParam = new URLSearchParams(location.search).get('live');
  const host = byId('trivia-live-host');
  const game = byId('trivia-live-game');
  const node = (tag,text) => {
    const el=document.createElement(tag);
    if (text!==undefined) el.textContent=text;
    return el;
  };
  async function request(path,body,signal) {
    const response=await fetch(path,{
      cache:'no-store',credentials:'same-origin',signal,
      ...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),
    });
    const result=await response.json();
    if (!response.ok) throw Error(result.error||'unavailable');
    return result;
  }
  function revealTo(container,state) {
    container.replaceChildren();
    if (state.phase!=='reveal') return;
    const heading=node('h3',`Correct answer: ${state.options[state.correct]}`);
    const counts=node('ul');
    state.options.forEach((option,index)=>counts.append(node('li',`${option} · ${state.counts[index]} votes`)));
    container.append(heading,counts);
    if(state.explanation)container.append(node('p',state.explanation));
  }

  if (game && codeParam!==null) {
    const code=codeParam.toUpperCase();
    const status=byId('trivia-live-status'), form=byId('trivia-live-answer');
    const field=byId('trivia-live-questions'), submit=form.querySelector('button');
    const clock=byId('trivia-live-clock');
    const endpoint=`/api/trivia/live?code=${encodeURIComponent(code)}`;
    let state, submitting=false, refresh, clockTick, clockDeadline;
    function stopClock() {
      clearTimeout(clockTick);
      clock.hidden=true;
    }
    function updateClock(next,suffix,changed) {
      stopClock();
      if (!next.acceptingVotes || !Number.isFinite(next.remainingMs)) {
        clockDeadline=undefined;
        return;
      }
      const estimate=performance.now()+next.remainingMs;
      const deadline=changed || clockDeadline===undefined ? estimate : Math.min(estimate,clockDeadline);
      clockDeadline=deadline;
      const tick=()=>{
        const left=deadline-performance.now();
        if (left<=0) {
          stopClock();
          form.hidden=true;
          if (next.pick===undefined && !submitting) status.textContent=`${suffix} · Answer window closed.`;
          return;
        }
        const seconds=Math.ceil(left/1000);
        const text=`${seconds} ${seconds===1?'second':'seconds'} left`;
        if (clock.textContent!==text) clock.textContent=text;
        clock.toggleAttribute('data-ending',seconds<=5);
        clock.hidden=false;
        clockTick=setTimeout(tick,left-(seconds-1)*1000);
      };
      tick();
    }
    function render(next) {
      const changed=state?.number!==next.number || state?.phase!==next.phase;
      state=next;
      byId('trivia-live-title').textContent=next.title;
      const suffix=`Question ${next.number} of ${next.length}`;
      const open=next.acceptingVotes;
      form.hidden=!open;
      if (next.phase==='open'&&changed) {
        field.replaceChildren(node('legend',next.prompt));
        next.options.forEach((option,pick)=>{
          const label=node('label'), radio=node('input');
          label.className='trivia-option';
          radio.type='radio';radio.name='answer';radio.value=String(pick);radio.required=true;
          label.append(radio,node('span',option));field.append(label);
        });
      }
      if (next.pick!==undefined && open) field.querySelector(`input[value="${next.pick}"]`).checked=true;
      field.disabled=next.pick!==undefined || submitting;
      submit.disabled=field.disabled;
      const message=next.phase==='finished'?'This TV game has ended.':
        next.phase==='waiting'?`${suffix} · Waiting for the host.`:
        next.phase==='reveal'?`${suffix} · Answer revealed.`:
        next.pick!==undefined?`${suffix} · Answer locked.`:
        open?`${suffix} · Answers are open.`:`${suffix} · Answer window closed.`;
      if (status.textContent!==message)status.textContent=message;
      updateClock(next,suffix,changed);
      if (changed)revealTo(byId('trivia-live-reveal'),next);
    }
    async function update() {
      if (document.hidden || submitting || refresh) return;
      const current=new AbortController();
      refresh=current;
      try {
        const next=await request(endpoint,undefined,current.signal);
        if (refresh===current)render(next);
      } catch(error) {
        if (refresh!==current) return;
        stopClock();
        form.hidden=true;
        status.textContent=error.message==='room_missing'?'Game not found. Check the TV code.':'Connection interrupted. Reconnecting…';
      } finally {
        if (refresh===current) refresh=undefined;
      }
    }
    if (!/^[A-Z2-9]{6}$/.test(code)) {
      status.textContent='Enter the six-character game code shown on TV.';
      return;
    }
    const timer=setInterval(()=>{if(state?.phase==='finished')clearInterval(timer);else void update();},3500);
    document.addEventListener('visibilitychange',update);
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const pick=new FormData(form).get('answer');
      if (submitting || pick===null || !state || state.pick!==undefined) return;
      submitting=true;
      refresh?.abort();
      refresh=undefined;
      field.disabled=true;
      submit.disabled=true;
      try {
        await request('/api/trivia/session',{});
        const next=await request(endpoint,{number:state.number,pick:Number(pick)});
        submitting=false;
        render(next);
      } catch(error) {
        await updateAfterFailedVote(error);
      }
    });
    async function updateAfterFailedVote(error) {
      submitting=false;
      await update();
      if (!form.hidden&&state?.pick===undefined)status.textContent=error.message==='start_session'
        ? 'Allow first-party cookies to answer.' : 'Couldn’t save that answer. You can retry.';
    }
    void update();
  }

  if (host) {
    const form=byId('trivia-live-host-form'), controls=byId('trivia-host-controls');
    const status=byId('trivia-host-status'), link=byId('trivia-host-link');
    const buttons=Array.from(controls.querySelectorAll('button'));
    const titles={code_in_use:'This code is already in use. Open the existing game or pick another code.',
      room_missing:'Game not found. Check the code.',room_changed:'The game changed. Refresh it before making another change.'};
    let state, code='', active=false;
    function display(next) {
      state=next;
      const labels={waiting:'Ready to open',open:'Answers open',reveal:'Answer revealed',finished:'Game ended'};
      status.textContent=`Game ${code} · Question ${next.number} of ${next.length} · ${labels[next.phase]}`;
      link.href=`/play?live=${encodeURIComponent(code)}`;
      link.textContent=new URL(link.href,location.origin).href;
      link.hidden=false;
      controls.hidden=false;
      const available={open:next.phase==='waiting',reveal:next.phase==='open',
        next:next.phase==='reveal'&&next.number<next.length,finish:next.phase!=='finished'};
      buttons.forEach(button=>{button.hidden=!available[button.dataset.liveAction];});
      const preview=byId('trivia-host-preview');
      preview.replaceChildren();
      if (next.hostPreview && next.phase!=='reveal') {
        const question=next.hostPreview;
        const options=node('ol');
        question.options.forEach((option,index)=>options.append(node('li',`${option}${index===question.correct?' · Correct answer':''}`)));
        preview.append(node('h3',question.prompt),options);
      }
      revealTo(byId('trivia-host-reveal'),next);
    }
    async function send(body) {
      if (active) return;
      active=true;
      try {display(await request(`/api/admin/trivia/live?code=${encodeURIComponent(code)}`,body));}
      catch(error){status.textContent=titles[error.message]||'Couldn’t update the game. Try again.';}
      finally {active=false;}
    }
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if (active) return;
      const entries=new FormData(form);
      code=entries.get('code').toUpperCase();
      state=undefined;
      controls.hidden=true;
      link.hidden=true;
      void send(event.submitter?.value==='load'?undefined:{action:'create',title:entries.get('title')});
    });
    controls.addEventListener('click',event=>{
      const action=event.target.closest('button[data-live-action]')?.dataset.liveAction;
      if (!action || !state) return;
      const seconds=byId('trivia-host-seconds');
      if (action==='open'&&!seconds.reportValidity())return;
      void send({action,number:state.number,phase:state.phase,seconds:Number(seconds.value)});
    });
  }
})();
