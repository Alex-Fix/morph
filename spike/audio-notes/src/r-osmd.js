import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
window.render = async (xml) => { const o = new OpenSheetMusicDisplay(document.getElementById('s'), { backend: 'svg', autoResize: false, drawTitle: false }); await o.load(xml); o.render(); return 'ok'; };
