import { Renderer, Stave, StaveNote, Formatter, VexFlow } from 'vexflow';
window.render = async () => {
  await document.fonts.ready;
  const el = document.getElementById('s');
  const r = new Renderer(el, Renderer.Backends.SVG); r.resize(360, 130);
  const ctx = r.getContext(), st = new Stave(5, 10, 340); st.addClef('treble').setContext(ctx).draw();
  Formatter.FormatAndDraw(ctx, st, ['c/4', 'e/4', 'g/4', 'b/4'].map((k) => new StaveNote({ keys: [k], duration: 'q' })));
  await new Promise((r) => setTimeout(r, 800));
  return VexFlow.BUILD ?? 'ok';
};
