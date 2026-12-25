import createVerovioModule from 'verovio/wasm';
import { VerovioToolkit } from 'verovio/esm';
window.render = async (xml) => { const tk = new VerovioToolkit(await createVerovioModule()); tk.setOptions({ pageWidth: 1000, adjustPageHeight: true, scale: 40 }); tk.loadData(xml); document.getElementById('s').innerHTML = tk.renderToSVG(1); return 'measures ok, pages ' + tk.getPageCount(); };
