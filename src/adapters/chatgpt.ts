import type {Theme} from '../policy';
// Confirmed on the user's actual page: html[data-theme="dark"].
// Do not infer the active theme from the site name or chatgpt-theme class.
export function chatgptHint(host:string,root:Pick<Element,'getAttribute'>):Theme {
 if(host!=='chatgpt.com')return 'UNKNOWN';
 return root.getAttribute('data-theme')==='dark'?'DARK':'UNKNOWN';
}
