(() => {
  const byId = id => document.getElementById(id);
  const element = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const request = async (url,method='GET',body) => {
    const response = await fetch(url,{method,credentials:'same-origin',cache:'no-store',
      ...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'unavailable');
    return data;
  };

  const form = byId('trivia-play');
  if (form) {
    const status = byId('trivia-status'), retry = byId('trivia-retry'), review = byId('trivia-review');
    const progress = byId('trivia-progress'), submit = form.querySelector('button');
    const board = byId('trivia-questions');
    let quiz, mode, busy = false;
    const showTotal = total => {byId('trivia-total').textContent = new Intl.NumberFormat('en-KE').format(total);};
    const modeText = () => {byId('trivia-mode').textContent = mode==='account'
      ? 'Points are saved to your Urban Gang account.'
      : 'Play free. Guest points are saved in this browser.';};
    const choices = () => quiz.questions.map((_,i)=>new FormData(form).get(`question-${i}`));
    const updateProgress = () => {
      const n = choices().filter(value=>value!==null).length;
      progress.textContent = `${n} of ${quiz.questions.length} answered`;
      submit.disabled = busy || n!==quiz.questions.length;
    };
    function showResult(result,popup) {
      status.textContent = `${result.points} points today. A new round opens at midnight, Nairobi time.`;
      form.hidden = true;
      progress.textContent = 'Round complete';
      const list = element('ol');
      result.answers.forEach((answer,i) => {
        const question = quiz.questions[i];
        const row = element('li');
        row.append(element('strong',question.prompt),element('p',`Your answer: ${question.options[answer.pick]}`),
          element('p',`${answer.pick===answer.correct?'Correct.':'Correct answer: '+question.options[answer.correct]+'.'} ${answer.explanation}`));
        list.append(row);
      });
      review.replaceChildren(element('h3','Answer review'),list);
      review.hidden = false;
      if (popup) {
        byId('trivia-result-copy').textContent = `${result.answers.filter(answer=>answer.pick===answer.correct).length} of ${result.answers.length} correct. You earned ${result.points} points.`;
        byId('trivia-result').showModal();
      }
    }
    async function load() {
      retry.hidden = true;
      status.textContent = 'Loading today’s questions…';
      try {
        const state = await request('/api/trivia');
        quiz = state.round;
        mode = state.mode;
        byId('trivia-round-heading').textContent = quiz.title;
        showTotal(state.total);
        modeText();
        if (state.result) return showResult(state.result,false);
        review.hidden = true;
        board.replaceChildren(...quiz.questions.map(({prompt,options},index)=>{
          const field = element('fieldset');
          field.append(element('legend',`${index+1}. ${prompt}`));
          options.forEach((option,value)=>{
            const label = element('label');label.className = 'trivia-option';
            const input = element('input');
            input.type='radio';input.name=`question-${index}`;input.value=value;input.required=true;
            label.append(input,element('span',option));field.append(label);
          });
          return field;
        }));
        form.hidden = false;
        status.textContent = '';
        updateProgress();
      } catch {
        status.textContent = 'Couldn’t load the quiz. Check your connection and try again.';
        retry.hidden = false;
      }
    }
    retry.addEventListener('click',load);
    form.addEventListener('change',updateProgress);
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if (busy || !quiz) return;
      const picks = choices();
      if (picks.some(value=>value===null)) return;
      busy = true;
      updateProgress();
      status.textContent = 'Saving your answers…';
      try {
        if (!mode) {
          const session = await request('/api/trivia/session','POST',{});
          mode = session.mode;modeText();
        }
        const state = await request('/api/trivia/answer','POST',{day:quiz.day,picks:picks.map(Number)});
        showTotal(state.total);
        showResult(state.result,true);
      } catch (error) {
        if (error.message==='round_finished') {
          status.textContent = 'Today’s round has changed. Load the new questions.';
          retry.hidden = false;form.hidden = true;
        } else if (error.message==='start_session') {
          mode = null;
          status.textContent = 'Allow first-party cookies to save points and submit again.';
        } else status.textContent = 'Couldn’t save your answers. You can submit again safely.';
      } finally {busy=false;updateProgress();}
      if (form.hidden && !retry.hidden) progress.textContent = '';
      if (!review.hidden) progress.textContent = 'Round complete';
    });
    void load();
  }

  const admin = byId('trivia-admin');
  if (admin) {
    const status = byId('trivia-admin-status'), date = admin.elements.namedItem('day');
    const title = admin.elements.namedItem('title'), remove = byId('trivia-admin-delete'), confirm = byId('trivia-confirm-delete');
    date.min = new Date(Date.now()+27*3600_000).toISOString().slice(0,10);
    const route = () => `/api/admin/trivia?day=${encodeURIComponent(date.value)}`;
    const field = name => admin.elements.namedItem(name);
    function populate(round) {
      title.value = round?.title || 'The daily fan quiz';
      for (let index=1;index<=3;index++) {
        const question = round?.questions[index-1];
        field(`prompt${index}`).value = question?.prompt || '';
        field(`explanation${index}`).value = question?.explanation || '';
        field(`correct${index}`).value = question?.correct ?? 0;
        for(let option=1;option<=3;option++)field(`option${index}-${option}`).value = question?.options[option-1] || '';
      }
    }
    const messages = {choose_future_date:'Choose a date from tomorrow through the next 180 days.',invalid_round:'Enter three distinct questions with three unique options and an explanation each.',sign_in_required:'Sign in to the Control Room as an owner.'};
    let working = false;
    function validDate() {
      if (date.reportValidity()) return true;
      status.textContent = messages.choose_future_date;
      return false;
    }
    async function act(method,body) {
      if (working || !validDate()) return;
      working = true;
      status.textContent = 'Working…';
      try {
        const data = await request(route(),method,body);
        if (method==='GET') {populate(data.round);status.textContent=data.round?'Scheduled round loaded.':'No custom round. Add your questions below.';}
        if (method==='PUT') status.textContent='Round saved for the selected date.';
        if (method==='DELETE') {populate(null);status.textContent='Custom round removed.';}
      } catch(error) {status.textContent=messages[error.message]||'The schedule could not be updated. Try again.';}
      finally {working=false;}
    }
    byId('trivia-admin-load').addEventListener('click',()=>void act('GET'));
    admin.addEventListener('submit',event=>{
      event.preventDefault();
      const questions = [1,2,3].map(index=>({prompt:field(`prompt${index}`).value,
        explanation:field(`explanation${index}`).value,correct:Number(field(`correct${index}`).value),
        options:[1,2,3].map(option=>field(`option${index}-${option}`).value)}));
      void act('PUT',{day:date.value,title:title.value,questions});
    });
    remove.addEventListener('click',()=>{if(validDate()){confirm.returnValue='cancel';confirm.showModal();}});
    confirm.addEventListener('close',()=>{if(confirm.returnValue==='remove')void act('DELETE');});
  }
})();
