import {expect,it,vi} from 'vitest';
import {resumeInlinePaystack} from '../lib/client/paystack-inline';

it('uses the initialized access code and treats callbacks only as a status check',async()=>{
 const verify=vi.fn();
 type Callbacks={onSuccess:()=>void;onCancel:()=>void;onError:()=>void};
 let callbacks:Callbacks|undefined;
 class Provider{
  resumeTransaction(code:string,handlers:Callbacks){expect(code).toBe('valid12345');callbacks=handlers;}
 }
 expect(await resumeInlinePaystack('valid12345',verify,async()=>Provider)).toBe(true);
 expect(verify).not.toHaveBeenCalled();
 callbacks!.onCancel();
 callbacks!.onSuccess();
 callbacks!.onError();
 expect(verify).toHaveBeenCalledTimes(1);
});

it('leaves the existing hosted checkout available when Inline cannot start',async()=>{
 const verify=vi.fn(),load=vi.fn(async()=>null);
 expect(await resumeInlinePaystack('https://other.test',verify,load)).toBe(false);
 expect(load).not.toHaveBeenCalled();
 expect(await resumeInlinePaystack('valid12345',verify,load)).toBe(false);
 expect(verify).not.toHaveBeenCalled();
});
