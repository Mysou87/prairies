// Plan du site, redessiné à partir de la capture (repère : image de 949 × 731 px).
// Formes = points SVG « x,y x,y … ». Noms provisoires, modifiables dans l'appli.
// etiq (facultatif) = [x, y, angle, taille] pour placer le nom quand le centre ne convient pas (bandes étroites).
// Types de soin de départ : [nom, délai (jours), rappel (jours avant), marge avant « en retard » (jours)]
// Délai 0 = pas de rappel automatique : la proprio choisit son rappel après chaque soin.
const TYPES_INITIAUX = [
  ['Vaccin grippe + tétanos', 365, 30, 14], ['Vaccin rhino', 183, 30, 14], ['Vaccin West Nile', 365, 30, 14],
  ['Parage', 0, 7, 0], ['Dentiste', 0, 7, 0], ['Ostéo', 0, 7, 0],
  ['Vermifuge', 0, 7, 0], ['Shiatsu', 0, 7, 0], ['Visite vétérinaire', 0, 7, 0],
];

const PLAN = {
  viewBox: '50 15 870 715',
  // équipistes où les chevaux circulent toute l'année : décor, pas des parcelles
  chemins: [
    '375,89 352,111',                                      // couloir devant la piste → zone du râtelier
    '375,89 452,114 527,154 600,160 680,150 770,140',      // entre les « Nord » et Centre clair / Bleue
    '345,124 450,163 528,199 600,193 722,183 748,180',     // entre Centre clair / Bleue et Bordeaux / Rouge haut
    '330,146 498,287 688,482',
    '551,156 545,180 535,200 525,250 495,285',             // couloir central sud-nord, rejoint le couloir devant les « Nord »
    '743,150 725,300 688,482',
  ],
  // zones qui ne sont pas des parcelles (dessinées SOUS les parcelles) ; etiq = [x, y, angle, taille] ; sansNom = pas d'étiquette
  zones: [
    // équipistes toujours ouvertes : le fond de la prairie, autour des parcelles
    { nom: 'Équipiste', forme: '258,118 697,530 518,722 62,315', classe: 'zone-couloir', etiq: [295, 507, 43, 11] },
    { nom: 'Équipiste extérieure', forme: '778,88 885,72 900,200 905,545 860,565 712,515 760,305 775,150', classe: 'zone-couloir', etiq: [889, 300, 88, 10] },
    { nom: 'Équipiste intérieure', forme: '756,365 877,367 875,456 864,458 871,509 861,516 722,463 730,453', classe: 'zone-couloir-int', etiq: [816, 372, 0, 8] },
    { nom: 'Entrée, foin', forme: '150,226 185,259 160,285 125,252', classe: 'zone-interdite', etiq: [155, 256, -45, 7] },
    { nom: 'Piste', forme: '265,105 352,25 385,38 372,62 302,135' },
    // jonction des couloirs près de la piste, avec le râtelier à foin : toujours ouverte
    { nom: 'Râtelier', forme: '308,141 344,108 366,114 354,134 328,153', classe: 'zone-ratelier' },
  ],
  // petits éléments dessinés PAR-DESSUS les parcelles (pas cliquables) : abris, râteliers, fumier…
  decors: [
    { nom: 'Abri', forme: '281,159 296,173 281,188 266,174', classe: 'deco-abri', etiq: [300, 186, 0, 7] },
    { nom: '', forme: '281,146 295,158 286,167 273,155', classe: 'deco-stabilise' },
    { nom: 'Fumier', forme: '243,142 263,160 245,178 225,160', classe: 'deco-fumier', etiq: [244, 160, -45, 7] },
    { nom: 'Poulailler', forme: '282,205 295,217 285,227 272,215', classe: 'deco-poulailler', etiq: [300, 230, 0, 7] },
    { nom: '', cercle: [177, 229, 6], classe: 'zone-ratelier' },             // râtelier rond
    { nom: '', forme: '257,125 264,132 257,139 250,132', classe: 'zone-ratelier' }, // râtelier carré
    { nom: 'Abri', forme: '846,546 868,546 868,557 846,557', classe: 'deco-abri', etiq: [857, 540, 0, 7] },  // contre la clôture sud
  ],
  reperes: [
    { texte: 'Abreuvoir', x: 688, y: 482, tx: 700, ty: 486 },   // prairie 2
    { texte: 'Abreuvoir', x: 648, y: 524, tx: 590, ty: 546 },   // prairie 3, en vis-à-vis
  ],
  prairies: [
    // prairie 1 : couloir extérieur (tout le tour) et couloir intérieur (autour de « Est bas ») = zones toujours ouvertes
    { nom: 'Prairie 1 (Est)', ordre: 1, parcelles: [
      { nom: 'Est haut', forme: '797,94 878,88 875,237 783,237' },
      { nom: 'Est milieu', forme: '783,240 875,240 872,364 760,364' },
      { nom: 'Est bas', forme: '766,379 865,380 863,447 852,449 858,496 739,458', etiq: [810, 425, 0, 12] },
      { nom: 'Est sud', forme: '723,467 861,519 877,534 859,558 764,560 718,534 715,490', etiq: [790, 530, 0, 12] },
    ]},
    { nom: 'Prairie 2 (Centre)', ordre: 2, foin: true, parcelles: [
      { nom: 'Nord 1', forme: '392,42 452,71 442,110 378,85' },
      { nom: 'Nord 2', forme: '452,71 470,80 514,97 503,140 455,115 442,110' },
      { nom: 'Nord 3', forme: '514,97 530,103 579,114 570,150 522,150 503,140' },
      { nom: 'Nord 4', forme: '579,114 598,118 646,113 638,146 597,150 570,150' },
      { nom: 'Nord 5', forme: '646,113 680,110 712,103 707,139 680,142 638,146' },
      { nom: 'Nord 6', forme: '712,103 778,90 775,133 707,139' },
      { nom: 'Centre clair', forme: '372,100 450,122 532,162 528,196 375,120', etiq: [455, 145, 24, 11] },
      { nom: 'Bleue', forme: '572,170 730,147 722,180 570,196' },
      { nom: 'Bordeaux', forme: '350,128 520,200 526,245 495,278 465,270 345,148', etiq: [455, 210, 32, 13] },
      { nom: 'Rouge haut', forme: '540,205 722,182 715,305 540,258' },
      { nom: 'Rouge bas', forme: '540,258 715,305 668,425 525,290' },
      { nom: 'Bande est 1', forme: '745,152 772,150 760,300 735,300', etiq: [753, 226, -86, 10] },
      { nom: 'Bande est 2', forme: '735,300 760,300 712,472 700,462', etiq: [727, 385, -73, 10] },
      { nom: 'Bande sud-ouest 1', forme: '307,156 330,142 490,290 470,306', etiq: [399, 224, 41, 10] },
      { nom: 'Bande sud-ouest 2', forme: '470,306 490,290 702,495 685,511', etiq: [587, 401, 42, 10] },
    ]},
    { nom: 'Prairie 3 (Sud)', ordre: 3, foin: true, parcelles: [
      // 4 grandes parcelles au centre, bande orange le long du côté nord-est, piste en herbe et zone des râteliers côté route
      { nom: 'Sud bleue', forme: '277,193 336,248 197,388 138,333', etiq: [237, 290, -45, 12] },
      { nom: 'Sud ardoise', forme: '336,248 423,330 284,470 197,388', etiq: [310, 359, -45, 12] },
      { nom: 'Sud violette', forme: '423,330 521,422 382,562 284,470', etiq: [402, 446, -45, 12] },
      { nom: 'Sud rouge', forme: '521,422 604,500 465,640 382,562', etiq: [493, 531, -45, 12] },
      { nom: 'Bande orange', forme: '296,157 647,486 636,497 285,168', etiq: [466, 327, 43, 8] },
      { nom: 'Piste en herbe', forme: '125,252 164,289 102,351 63,314', etiq: [114, 302, -45, 9] },
      { nom: 'Zone des râteliers', forme: '243,133 272,160 179,253 150,226', etiq: [209, 194, -45, 7.5] },
    ]},
  ],
};
