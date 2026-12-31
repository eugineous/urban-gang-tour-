export type DocumentPreview = { key: string; html: string; computed: Record<string, unknown>; message: string };
export function previewResult(key: string, status: number, data: any): DocumentPreview {
  if(status===200&&typeof data?.html==='string'&&data.html.trim()){
    const computed=data.computed&&typeof data.computed==='object'&&!Array.isArray(data.computed)?data.computed:{};
    return {key,html:data.html,computed,message:''};
  }
  const message=status===401||status===403?'Sign in with document access to load the preview.':
    status===503&&data?.error==='db_not_configured'?'Document preview cannot access the database right now. Your entries are kept.':
    status===0?'Could not connect to the document preview. Your entries are kept.':
    status===400?'The preview could not be prepared. Check the form entries and try again.':
    'The document preview is unavailable. Your entries are kept.';
  return {key,html:'',computed:{},message};
}
