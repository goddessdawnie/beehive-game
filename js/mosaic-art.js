// Kae's existing illustrated assets/kae_cutout.webp, reduced to a 32 × 22
// alpha-aware pixel grid. Warm eye/horn highlights are retained separately
// rather than lost in the average. The palette and cell indices are fixed.
export const kaeMosaic = Object.freeze({
  id: 'kae-portrait-v1', width: 32, height: 22,
  colors: Object.freeze([
    Object.freeze({name:'Stone', hex:'#b8ad9f'}),
    Object.freeze({name:'Deep plum', hex:'#271527'}),
    Object.freeze({name:'Aubergine', hex:'#442142'}),
    Object.freeze({name:'Mulberry', hex:'#64335b'}),
    Object.freeze({name:'Amethyst', hex:'#89507a'}),
    Object.freeze({name:'Orchid', hex:'#b96f9f'}),
    Object.freeze({name:'Lilac', hex:'#dc9fc5'}),
    Object.freeze({name:'Bronze', hex:'#8b5c43'}),
    Object.freeze({name:'Gold', hex:'#dab04a'}),
    Object.freeze({name:'Pale gold', hex:'#ffe89b'}),
  ]),
  target: Object.freeze([
    '00000000000000000000000000000000',
    '00000000000070000000000000000000',
    '00000000000002225700000000000000',
    '00000000007004422340000000000000',
    '00000000000884222346000000000000',
    '00000000000088223333000000000000',
    '00000000000421233329500000000000',
    '00000000033321188223400000000000',
    '00000000005422227332300000000000',
    '00000004333542222223500244000000',
    '00000442123444133313700113400000',
    '00004421122234211375403111230000',
    '00044211133433121177442211233000',
    '00043231211133112373144331322200',
    '00033333332122113371122233333200',
    '00434434421222233212111113443420',
    '00354531111122222122221112333030',
    '00302131111111244544433333332000',
    '00001121233211444444432322132000',
    '00002111111113454321111111122370',
    '00000003333332522222222223344400',
    '00000000000000300000000000000000',
  ].join('').split('').map(Number))
});
