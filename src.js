import './style.css';
import {startShellTheme} from './shell-theme.mjs';
import {createEditor} from '@rhwp/editor';
const shellTheme=startShellTheme();
const loading=document.querySelector('#loading');
try {
  const editor=await createEditor('#editor',{height:'100%',width:'100%',studioUrl:new URL('/rhwp/',location.origin).href});
  shellTheme.attachEditor(editor.element);
  loading.hidden=true;
} catch(error) {
  console.error('편집기 초기화 실패:',error);
  loading.innerHTML='<div class="loading-card"><strong>편집기를 불러오지 못했어요.</strong><p>인터넷 연결을 확인한 후 새로고침해 주세요.</p></div>';
}
