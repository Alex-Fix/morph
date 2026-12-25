import { Renderer, Stave, StaveNote, Formatter, VexFlow, Font } from 'vexflow/core';
window.render = async () => {
  await Font.load('Bravura', '/out/bravura.woff2');
  await Font.load('Academico', '/out/academico.woff2');
  VexFlow.setFonts('Bravura', 'Academico');
  const r = new Renderer(document.getElementById('s'), Renderer.Backends.SVG); r.resize(360, 130);
  const ctx = r.getContext(), st = new Stave(5, 10, 340); st.addClef('treble').setContext(ctx).draw();
  Formatter.FormatAndDraw(ctx, st, ['c/4', 'e/4', 'g/4', 'b/4'].map((k) => new StaveNote({ keys: [k], duration: 'q' })));
  await new Promise((r) => setTimeout(r, 300));
  return 'ok';
};
