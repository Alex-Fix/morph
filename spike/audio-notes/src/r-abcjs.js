import abcjs from 'abcjs';
window.render = async () => { abcjs.renderAbc('s', 'X:1\nM:4/4\nL:1/4\nK:C\nC E G B | c2 z2 |]\n', { responsive: 'resize' }); return 'ok'; };
