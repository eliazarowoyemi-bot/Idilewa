// Heritage Library V22.0 catalogue.
// One source of truth for the age groups, the 21 books, the reader passages and
// the filters. The page (src/heritageLibraryPage.js) renders from this file.

function landscape(small, full, alt) {
  return {
    src: `/assets/aistudio/${small}`,
    srcset: `/assets/aistudio/${small} 800w, /assets/aistudio/${full} 1600w`,
    width: 800,
    height: 450,
    alt,
  };
}

function scene(small, smallWidth, smallHeight, full, fullWidth, alt) {
  return {
    src: `/assets/aistudio/${small}`,
    srcset: `/assets/aistudio/${small} ${smallWidth}w, /assets/aistudio/${full} ${fullWidth}w`,
    width: smallWidth,
    height: smallHeight,
    alt,
  };
}

export const AGE_GROUPS = [
  {
    age: '3–5',
    label: 'Ages 3–5',
    name: 'Little Explorers',
    tone: 'rose',
    image: landscape(
      'v5-m-academy-800_36aba4b8.webp', 'v5-m-academy_040da2d6.webp',
      'A mother reading a picture book with two young children',
    ),
  },
  {
    age: '6–8',
    label: 'Ages 6–8',
    name: 'Young Adventurers',
    tone: 'sky',
    image: scene(
      'v5-scene-craft-proud-480_04f9454c.webp', 480, 475,
      'v5-scene-craft-proud_04f9454c.webp', 626,
      'A girl proudly holding a model windmill she built with her mother',
    ),
  },
  {
    age: '9–12',
    label: 'Ages 9–12',
    name: 'Curious Champions',
    tone: 'leaf',
    image: landscape(
      'v5-m-market-maths-800_7c352c79.webp', 'v5-m-market-maths_d86ccea8.webp',
      'A boy counting coins beside bowls of fruit at a market',
    ),
  },
  {
    age: '13–15',
    label: 'Ages 13–15',
    name: 'Heritage Explorers',
    tone: 'violet',
    image: scene(
      'v5-scene-oral-recording-480_dda19a86.webp', 480, 474,
      'v5-scene-oral-recording_dda19a86.webp', 627,
      'A teenager recording an elder telling a heritage story',
    ),
  },
  {
    age: '16+',
    label: 'Ages 16+',
    name: 'Heritage Ambassadors',
    tone: 'amber',
    image: landscape(
      'v5-m-learner-800_9e71cbc6.webp', 'v5-m-learner_0e169e81.webp',
      'A young woman studying with a laptop and headphones',
    ),
  },
];

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'yo', label: 'Yorùbá' },
  { code: 'ig', label: 'Igbo' },
  { code: 'ha', label: 'Hausa' },
  { code: 'sw', label: 'Kiswahili' },
];

const LANGUAGE_LABELS = Object.fromEntries(LANGUAGES.map((language) => [language.code, language.label]));
const foldLanguage = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const LANGUAGE_CODES = Object.fromEntries(LANGUAGES.flatMap((language) => [
  [language.label.toLowerCase(), language.code],
  [foldLanguage(language.label), language.code],
]));

export function languageCodeFor(value) {
  const raw = String(value || '').trim();
  if (!raw) return 'en';
  const lower = raw.toLowerCase();
  if (LANGUAGE_LABELS[lower]) return lower;
  if (LANGUAGE_CODES[lower]) return LANGUAGE_CODES[lower];
  const folded = foldLanguage(raw);
  if (LANGUAGE_CODES[folded]) return LANGUAGE_CODES[folded];
  return 'en';
}

export function languageLabelFor(value) {
  return LANGUAGE_LABELS[languageCodeFor(value)];
}

// Book order follows the V22.0 catalogue grid: the four launch titles, the
// five age journeys, then the rest of the collection.
export const BOOKS = [
  {
    id: 'ade-and-the-fallen-books',
    title: 'Adé and the Fallen Books',
    age: '3–5',
    chapters: 4,
    passages: 12,
    category: 'Character, Morals & Wisdom',
    languages: ['English', 'Yorùbá', 'Igbo', 'Hausa', 'Kiswahili'],
    image: landscape(
      'v5-dest-language-800_8eb31546.webp', 'v5-dest-language_a3530157.webp',
      'Two children reading an open book beside heritage art',
    ),
    story: {
      en: [
        ['A bright morning', 'Adé is walking to school. “Good morning!” says Adé. “Good morning!” says Títí. Títí is carrying three books: red, blue and green. Suddenly, two books fall to the ground. “Oh dear!” says Títí. Adé stops and asks, “Can I help you?” Together they pick up the books and carry them to class.'],
        ['Kindness travels', '“Thank you, Adé!” says Títí. Their teacher smiles. Later, a younger child cannot reach his water bottle. Títí helps him. The teacher says, “Ìwà l\'ẹwà. Good character is beauty.” Adé learns that kind actions matter. The next morning, he sees someone who needs help and offers to help again.'],
      ],
      yo: [
        ['Òwúrọ̀ kan', 'Ní òwúrọ̀ kan, Adé ń lọ sí ilé ẹ̀kọ́. “Ẹ káàárọ̀!” ni Adé sọ. Títí gbé ìwé mẹ́ta lọ́wọ́. Lójijì, ìwé méjì ṣubú. “Áà, àwọn ìwé mi!” ni Títí sọ. Adé dúró. “Ṣé kí n ràn ẹ́ lọ́wọ́?” ni ó béèrè. Wọ́n jọ kó àwọn ìwé náà wọ yàrá ìkẹ́kọ̀ọ́.'],
        ['Inú rere', '“Ẹ ṣé, Adé!” ni Títí sọ. Olùkọ́ wọn rẹ́rìn-ín músẹ́. Nígbà tó yá, Títí tún ran ọmọ kékeré kan lọ́wọ́. Olùkọ́ sọ pé, “Ìwà l\'ẹwà.” Adé kọ́ pé ìwà rere ṣe pàtàkì. Ní òwúrọ̀ ọjọ́ kejì, ó tún pinnu láti ran ẹlòmíràn lọ́wọ́.'],
      ],
    },
  },
  {
    id: 'the-colourful-kite',
    title: 'The Colourful Kite',
    age: '6–8',
    chapters: 6,
    passages: 19,
    category: 'Character, Morals & Wisdom',
    languages: ['English', 'Yorùbá'],
    image: landscape(
      'v5-m-journey-800_994f92af.webp', 'v5-m-journey_5862f440.webp',
      'A girl with a backpack setting off on a journey path',
    ),
    story: {
      en: [
        ['The kite competition', 'Fẹ́mi and his friend Rónkẹ́ entered the neighbourhood kite competition. Fẹ́mi decorated his kite with bright colours. Rónkẹ́ made hers from reused paper. When a strong wind arrived, Rónkẹ́\'s kite became tangled in a tree. Fẹ́mi wanted to win, but he saw that she was upset.'],
        ['A difficult choice', 'Fẹ́mi stopped preparing his own kite and asked an adult to help them retrieve Rónkẹ́\'s safely. When they returned, he noticed that his kite had a tear. He could have borrowed a different kite and claimed it was his, but the rules said each child must fly the kite they made. He told the organiser the truth.'],
        ['A different prize', 'Fẹ́mi did not win the longest-flight prize. Instead, the organiser praised his honesty and care for another person. Rónkẹ́ thanked him. Their grandmother explained, “Ìwà l\'ẹwà.” Fẹ́mi realised that winning was exciting, but being trustworthy was more important.'],
      ],
      yo: [
        ['Ìdíje àṣá', 'Fẹ́mi àti ọ̀rẹ́ rẹ̀ Rónkẹ́ wọ ìdíje àṣá ní àdúgbò wọn. Fẹ́mi fi àwọn àwọ̀ ẹlẹ́wà ṣe àṣá rẹ̀ lọ́ṣọ̀ọ́. Rónkẹ́ sì fi bébà tí wọ́n tún lò ṣe tirẹ̀. Nígbà tí ẹ̀fúùfù líle fẹ́, àṣá Rónkẹ́ dì mọ́ igi. Inú rẹ̀ bàjẹ́.'],
        ['Ìpinnu tó ṣòro', 'Fẹ́mi dá iṣẹ́ tirẹ̀ dúró, ó sì pe àgbàlagbà kan láti ràn wọ́n lọ́wọ́. Nígbà tí wọ́n padà, ó rí i pé àṣá tirẹ̀ ti ya díẹ̀. Ó lè fi àṣá ẹlòmíràn dípò tirẹ̀, ṣùgbọ́n ìlànà ìdíje kò gbà á láyè. Ó sọ òtítọ́ fún olùṣètò ìdíje náà.'],
        ['Ẹ̀bùn mìíràn', 'Fẹ́mi kò gba ẹ̀bùn àṣá tó fò jìnnà jù. Ṣùgbọ́n àwọn ènìyàn mọrírì òtítọ́ àti inú rere rẹ̀. Rónkẹ́ dúpẹ́ lọ́wọ́ rẹ̀. Ìyá àgbà wọn sọ pé, “Ìwà l\'ẹwà.” Fẹ́mi lóye pé ìwà rere ṣe pàtàkì ju ìṣẹ́gun lọ.'],
      ],
    },
  },
  {
    id: 'the-mystery-of-the-missing-market-money',
    title: 'The Mystery of the Missing Market Money',
    age: '9–12',
    chapters: 8,
    passages: 25,
    category: 'Mysteries & Great Adventures',
    languages: ['English', 'Yorùbá'],
    image: landscape(
      'v5-m-money-800_be4d2c5e.webp', 'v5-m-money_2f77e8ce.webp',
      'A young girl saving coins in a glass jar',
    ),
    story: {
      en: [
        ['A busy market day', 'Every Saturday Ànìké visited the market with her grandmother. The traders were collecting money to repair a reading-room roof. Mrs Àlàbí counted the donations and placed them in a brown envelope. A strong gust of wind swept through the market. Baskets tipped, oranges rolled and people rushed to secure their stalls.'],
        ['The accusation', 'When the confusion ended, the envelope was missing. A trader pointed at Sẹ́gun, a delivery assistant. “He was near the table,” she said. Sẹ́gun insisted he had taken nothing. Ànìké noticed that nobody had actually seen him touch the envelope. She asked the adults to search before accusing anyone.'],
        ['Following the evidence', 'Ànìké remembered the wind and the rolling oranges. With adult permission, she and Fẹ́mi searched behind crates and under the stalls. They found the sealed envelope wedged behind a wooden box. Mrs Àlàbí checked the money against her written record. Nothing was missing.'],
        ['The apology', 'The trader apologised to Sẹ́gun, who explained how hurtful the accusation had been. Mrs Àlàbí insisted that the correction should be shared with everyone who had heard the rumour. Ànìké\'s grandmother explained that Ìwà l\'ẹwà also means treating others fairly and taking responsibility for our words.'],
        ['A better system', 'The traders agreed that two adults would count contributions together and store them securely. Weeks later, the reading room reopened. Sẹ́gun helped carry books inside. Ànìké realised that good character includes kindness, truthfulness and the courage to prevent injustice.'],
      ],
      yo: [
        ['Ọjọ́ ọjà', 'Ní gbogbo ọjọ́ Àbámẹ́ta, Ànìké máa ń bá ìyá àgbà rẹ̀ lọ sí ọjà. Àwọn oníṣòwò ń kó owó jọ láti tún òrùlé yàrá ìkàwé ṣe. Ìyáàfin Àlàbí ka owó náà, ó sì fi sínú àpò ìwé. Lójijì, ẹ̀fúùfù líle fẹ́, àwọn agbọ̀n sì ṣubú.'],
        ['Ẹ̀sùn', 'Nígbà tí ìdàrúdàpọ̀ náà parí, àpò ìwé owó náà ti sọnù. Oníṣòwò kan tọ́ka sí Sẹ́gun. Sẹ́gun sọ pé òun kò mú owó kankan. Ànìké ṣàkíyèsí pé kò sí ẹni tó rí Sẹ́gun mú àpò náà. Ó ní kí àwọn àgbàlagbà kọ́kọ́ wá a.'],
        ['Wíwá ẹ̀rí', 'Ànìké rántí ẹ̀fúùfù àti àwọn ọsàn tó tú ká. Pẹ̀lú ìyọ̀nda àwọn àgbàlagbà, òun àti Fẹ́mi wá àpò náà lẹ́yìn àwọn àpótí. Wọ́n rí i níbẹ̀. Ìyáàfin Àlàbí ṣàyẹ̀wò owó náà. Kò sí owó tó sọnù.'],
        ['Àforíjì', 'Oníṣòwò náà tọrọ àforíjì lọ́wọ́ Sẹ́gun. Sẹ́gun ṣàlàyé bí ẹ̀sùn náà ṣe bà á nínú jẹ́. Ìyáàfin Àlàbí sọ pé ó yẹ kí wọ́n tún ṣàlàyé òtítọ́ fún gbogbo ẹni tó gbọ́ ẹ̀sùn náà. Ìyá àgbà Ànìké ṣàlàyé pé ìwà rere tún túmọ̀ sí ṣíṣe ìdájọ́ òdodo.'],
        ['Ìlànà tó dára', 'Àwọn oníṣòwò pinnu pé àgbàlagbà méjì yóò máa ka owó papọ̀, kí wọ́n sì tọ́jú rẹ̀ dáadáa. Nígbà tí wọ́n tún ṣí yàrá ìkàwé náà, Sẹ́gun ran wọ́n lọ́wọ́ láti gbé ìwé wọlé. Ànìké kọ́ pé ìwà rere ní òtítọ́, inú rere àti ìdájọ́ òdodo nínú.'],
      ],
    },
  },
  {
    id: 'the-festival-that-nearly-failed',
    title: 'The Festival That Nearly Failed',
    age: '13–15',
    chapters: 10,
    passages: 31,
    category: 'Culture, Festivals & Traditions',
    languages: ['English', 'Yorùbá'],
    image: landscape(
      'v5-m-presentation-800_14ea2b55.webp', 'v5-m-presentation_29f038c4.webp',
      'Three young people presenting their ideas to a group',
    ),
    story: {
      en: [
        ['A promise to the community', 'At a youth cultural centre, Tọ́pẹ́ led a committee preparing a heritage festival. Their plan included storytelling, food stalls and language performances. The team promised accessible seating and fair payment for contributors. As the event approached, the budget tightened.'],
        ['The tempting shortcut', 'A sponsor offered additional money on condition that its branding replaced the names of local artists on the programme. One committee member argued that nobody would mind. Tọ́pẹ́ was tempted: without the money, the festival might shrink. But Sàdé, the volunteer coordinator, reminded the group that they had promised to recognise everyone\'s work.'],
        ['A mistake becomes public', 'Tọ́pẹ́ accepted the sponsor\'s draft poster without consulting the artists. When the poster appeared online, performers complained. Some threatened to withdraw. Rather than blame the designer, Tọ́pẹ́ admitted that the approval was her responsibility. She apologised directly and paused distribution.'],
        ['Repairing trust', 'The committee held an open meeting with artists, volunteers and the sponsor. They agreed to restore proper credits, revise the funding terms and publish a transparent budget summary. The programme became smaller, but the contributors felt respected. Sàdé explained the proverb Ìwà l\'ẹwà: a leader\'s character appears in how they treat others, especially when mistakes are costly.'],
        ['A different success', 'On festival day, children listened to stories in Yorùbá, Igbo, Hausa and Kiswahili. Tọ́pẹ́ thanked the team publicly and described the changes they had made. The festival was not flawless, but it was honest. She learned that ethical leadership means sharing credit, admitting mistakes and repairing harm rather than protecting an image of perfection.'],
      ],
    },
  },
  {
    id: 'the-price-of-a-good-name',
    title: 'The Price of a Good Name',
    age: '16+',
    chapters: 12,
    passages: 37,
    category: 'Character, Morals & Wisdom',
    languages: ['English', 'Yorùbá'],
    image: landscape(
      'v5-role-learn-800_cd745a13.webp', 'v5-role-learn_dbe4ed4e.webp',
      'A young woman studying with a book',
    ),
    story: {
      en: [
        ['A reputation built in public', 'A community innovation foundation was selecting a director for a new cultural archive. Lámídé was an impressive speaker whose presentations attracted sponsors. Bísí was a careful researcher who documented sources and consulted contributors. The selection panel admired both candidates, but their strengths were different.'],
        ['The disputed archive', 'A donor offered to fund the archive if the foundation would publish a collection of recorded oral histories quickly. Bísí raised concerns: several recordings lacked documented consent and some speakers had agreed only to private research use. Lámídé argued that publication would preserve the material before it disappeared. The debate was not about whether preservation mattered, but whether an admirable goal justified bypassing consent.'],
        ['Evidence, not appearances', 'The panel examined the records. It found that the donor\'s proposed timeline could not accommodate meaningful permissions review. Members resisted turning the issue into a personal contest. They assessed documented actions, ethical judgement, relevant skills and willingness to change course. Lámídé acknowledged that urgency had made him dismiss legitimate concerns. Bísí admitted that her own communication plan needed improvement.'],
        ['A principled compromise', 'The foundation postponed public release of disputed recordings. It developed a consent process, a culturally sensitive access policy and a plan for community representatives to review sensitive materials. The donor agreed to fund digitisation first, with publication only where rights and permissions were clear. The candidates worked together on a revised proposal.'],
        ['What character requires', 'In a public discussion, Bísí introduced Ìwà l\'ẹwà. She cautioned against using the proverb to declare that one person was wholly good and another wholly bad. Character is demonstrated through repeated choices, including how people respond to correction. The archive\'s success would be measured not only by the number of recordings saved but also by the trust maintained with the communities whose voices they carried. The panel selected a director through a documented process and created continuing oversight. Their conclusion was simple: a good reputation can attract attention, but ethical conduct must sustain it.'],
      ],
    },
  },
  {
    id: 'the-little-robot-who-learnt-to-share',
    title: 'The Little Robot Who Learnt to Share',
    age: '3–5',
    chapters: 4,
    passages: 13,
    category: 'Robotics & Technology',
    languages: ['English', 'Yorùbá', 'Igbo', 'Hausa', 'Kiswahili'],
    image: landscape(
      'v5-dest-create-800_03bfdfe3.webp', 'v5-dest-create_cc9343cf.webp',
      'Two young children building with a laptop and a friendly robot',
    ),
    story: {
      en: [
        ['One toy, two hands', 'Tami brought her little robot to playgroup. The robot carried blocks in its tray. When another child reached for a red block, the robot held on tight. Tami showed it how to pass the block gently. The robot rolled forward and placed it in the waiting hands. Everyone clapped.'],
      ],
    },
  },
  {
    id: 'grandmas-solar-powered-garden',
    title: "Grandma's Solar-Powered Garden",
    age: '6–8',
    chapters: 6,
    passages: 19,
    category: 'Science & Nature',
    languages: ['English', 'Yorùbá', 'Kiswahili'],
    image: scene(
      'v5-scene-craft-build-480_7902af9f.webp', 480, 475,
      'v5-scene-craft-build_7902af9f.webp', 626,
      'A girl and her mother building a model windmill together',
    ),
    story: {
      en: [
        ['The sunny garden', 'Grandma\'s tomatoes stopped growing when the rainy season was late. Her grandson Jide had an idea. They fitted a small solar panel beside the water tank. Each morning, sunlight charged the pump and water trickled to the plants. By harvest time, the garden was full of red and green again.'],
      ],
    },
  },
  {
    id: 'anike-and-the-ai-mystery',
    title: 'Ànìké and the AI Mystery',
    age: '9–12',
    chapters: 8,
    passages: 25,
    category: 'AI & Digital Literacy',
    languages: ['English', 'Yorùbá'],
    image: landscape(
      'v5-m-coding-800_dbf6bafc.webp', 'v5-m-coding_8ca10227.webp',
      'A boy learning to code beside a small robot',
    ),
    story: {
      en: [
        ['The answer that sounded sure', 'The classroom helper answered every question in a confident voice. Ànìké asked it who won the school spelling cup. It named someone who had never entered. She checked the school newsletter and found the real winner. From then on, Ànìké asked the helper to show its sources.'],
      ],
    },
  },
  {
    id: 'mission-to-mars',
    title: 'Mission to Mars',
    age: '13–15',
    chapters: 10,
    passages: 31,
    category: 'Space & Engineering',
    languages: ['English', 'Yorùbá'],
    image: landscape(
      'v5-dest-games-800_02b444b7.webp', 'v5-dest-games_04a8f79d.webp',
      'A girl planning an island route with a map and compass',
    ),
    story: {
      en: [
        ['The long waiting list', 'Six students were chosen for the Mars habitat challenge. They had to plan a journey with limited water and power. Kofa wanted to rush ahead and collect rocks. Ada suggested making a map of every stop first. Their careful plan kept the whole team safe until the last signal.'],
      ],
    },
  },
  {
    id: 'the-scientists-ethical-dilemma',
    title: "The Scientist's Ethical Dilemma",
    age: '16+',
    chapters: 12,
    passages: 37,
    category: 'Science & Ethics',
    languages: ['English', 'Yorùbá'],
    image: scene(
      'v5-scene-rain-measure-480_4eb70158.webp', 480, 474,
      'v5-scene-rain-measure_4eb70158.webp', 627,
      'Two schoolgirls measuring rainwater in a clear gauge',
    ),
    story: {
      en: [
        ['A result too neat', 'Dr Ayo had almost finished the water study when one set of readings looked perfectly even. The junior researcher admitted she had filled the gaps from memory. Dr Ayo paused publication and repeated the tests. The new numbers were less tidy, but they were true.'],
      ],
    },
  },
  {
    id: 'the-children-of-the-water-garden',
    title: 'The Children of the Water Garden',
    age: '9–12',
    chapters: 8,
    passages: 25,
    category: 'Animals, Nature & Environment',
    languages: ['English'],
    image: scene(
      'v5-scene-garden-lab-480_ea6bdc69.webp', 480, 239,
      'v5-scene-garden-lab_ea6bdc69.webp', 883,
      'Three school children exploring a garden together',
    ),
    story: {
      en: [
        ['Frogs in the vegetables', 'The children watered the school garden every morning. One day, tiny frogs appeared between the lettuce leaves. The teacher explained that clean water had brought them back. The class built a shallow pond at the edge of the beds and kept the water clear all term.'],
      ],
    },
  },
  {
    id: 'the-young-inventors-of-eko',
    title: 'The Young Inventors of Èkó',
    age: '9–12',
    chapters: 8,
    passages: 25,
    category: 'Science & Innovation',
    languages: ['English'],
    image: landscape(
      'v5-m-world-800_1d75e6a1.webp', 'v5-m-world_9470a577.webp',
      'A girl planning a miniature model town on a table',
    ),
    story: {
      en: [
        ['A ramp for everyone', 'The inventors club in Èkó met every Thursday. Their school steps were hard for a classmate using crutches. The club measured the slope and built a wooden ramp. On Monday, everyone in the class reached the library without help.'],
      ],
    },
  },
  {
    id: 'the-musicians-archive',
    title: "The Musician's Archive",
    age: '16+',
    chapters: 12,
    passages: 37,
    category: 'Culture, Festivals & Traditions',
    languages: ['English'],
    image: landscape(
      'v5-m-heritage-800_c52efde9.webp', 'v5-m-heritage_00b3c117.webp',
      'An elder sharing a story with a young girl',
    ),
    story: {
      en: [
        ['Songs on old tapes', 'Baba Kola kept a bag of old recordings from his touring days. His granddaughter asked to hear them. She set up a microphone and asked him to tell the story behind each song. The recordings are now part of the town library archive.'],
      ],
    },
  },
  {
    id: 'the-weavers-unexpected-tale',
    title: "The Weaver's Unexpected Tale",
    age: '13–15',
    chapters: 10,
    passages: 31,
    category: 'Folktales & Legends',
    languages: ['English'],
    image: landscape(
      'v5-m-creative-800_d796c447.webp', 'v5-m-creative_5e10a71d.webp',
      'A girl painting a colourful pattern with a brush and palette',
    ),
    story: {
      en: [
        ['The pattern that told a story', 'Every cloth on the loom carried a pattern, but nobody knew what the oldest one meant. The weaver\'s granddaughter looked through her notebooks and found a faded sketch beside a short verse. She wove them together. At the festival, elders read the pattern aloud.'],
      ],
    },
  },
  {
    id: 'the-code-that-changed-our-town',
    title: 'The Code That Changed Our Town',
    age: '13–15',
    chapters: 10,
    passages: 31,
    category: 'Science & Innovation',
    languages: ['English'],
    image: landscape(
      'v5-m-discover-800_0911f85c.webp', 'v5-m-discover_f34d5e43.webp',
      'A young woman testing an app on a tablet beside large interface screens',
    ),
    story: {
      en: [
        ['The library code', 'The three friends built a small program for their school library. It reminded pupils when a book was due. Soon every class used it. The town council asked them to share the code with the new community centre.'],
      ],
    },
  },
  {
    id: 'the-climate-of-home',
    title: 'The Climate of Home',
    age: '16+',
    chapters: 12,
    passages: 37,
    category: 'Animals, Nature & Environment',
    languages: ['English'],
    image: landscape(
      'v5-m-family-800_e9df5c13.webp', 'v5-m-family_c21992c8.webp',
      'A father and daughter placing a star on a nature chart beside a small plant',
    ),
    story: {
      en: [
        ['The weather diary', 'Aisha wrote down the weather every morning for a term. She drew the rain, the heat and the trees near her school. Her chart showed that the stream ran low in the hot months. Her class planted shade trees beside it and promised to keep watch.'],
      ],
    },
  },
  {
    id: 'grandmothers-story-basket',
    title: "Grandmother's Story Basket",
    age: '3–5',
    chapters: 4,
    passages: 13,
    category: 'Folktales & Legends',
    languages: ['English'],
    image: landscape(
      'v5-role-parent-800_bc870750.webp', 'v5-role-parent_c1abcc2e.webp',
      'A mother and father reading a story with their daughter beside a woven basket',
    ),
    story: {
      en: [
        ['The basket of tales', 'Every evening, Grandmother opened her woven basket and chose one small object from inside. A seed told of patience. A feather told of kindness. Ada listened closely. One day, she would place a new story in the basket for the children who came after her.'],
      ],
    },
  },
  {
    id: 'the-little-palace-gardener',
    title: 'The Little Palace Gardener',
    age: '3–5',
    chapters: 4,
    passages: 13,
    category: 'Kings, Queens & Kingdoms',
    languages: ['English'],
    image: scene(
      'v5-scene-play-beads-480_c4e3a024.webp', 480, 475,
      'v5-scene-play-beads_c4e3a024.webp', 626,
      'A mother and daughter playing a counting game in a sunny courtyard garden',
    ),
    story: {
      en: [
        ['The boy who watered the roses', 'Tayo helped the palace gardener every morning. He carried water to the roses near the gate. When the king passed by, he stopped to smell them. He asked who cared for the garden. "The boy who keeps his promise," said the gardener.'],
      ],
    },
  },
  {
    id: 'the-mystery-of-the-missing-bracelet',
    title: 'The Mystery of the Missing Bracelet',
    age: '6–8',
    chapters: 6,
    passages: 19,
    category: 'Mysteries & Great Adventures',
    languages: ['English'],
    image: scene(
      'v5-scene-heritage-beads-480_7884b8f0.webp', 480, 475,
      'v5-scene-heritage-beads_7884b8f0.webp', 626,
      'A mother and daughter threading a beaded bracelet together in a courtyard',
    ),
    story: {
      en: [
        ['The beads on the floor', 'Mummy\'s bracelet was missing from the table. Kemi saw three red beads near the door. She followed the trail behind the curtain and found the cat playing with it. The bracelet was safe. Kemi asked the cat to share, but the cat just purred.'],
      ],
    },
  },
  {
    id: 'the-little-inventor-of-lagos',
    title: 'The Little Inventor of Lagos',
    age: '6–8',
    chapters: 6,
    passages: 19,
    category: 'Science & Innovation',
    languages: ['English'],
    image: landscape(
      'v5-dest-maths-800_44dbbf17.webp', 'v5-dest-maths_9d4ff62e.webp',
      'Two children building shapes and blocks together on a table',
    ),
    story: {
      en: [
        ['The windy window', 'The window in Funke\'s classroom would not stay open. On hot days, the class felt sleepy. Funke built a small wooden holder with a pin and two wheels. The window stayed open all morning. Her teacher placed it on the science shelf.'],
      ],
    },
  },
  {
    id: 'a-little-tortoises-big-promise',
    title: "A Little Tortoise's Big Promise",
    age: '3–5',
    chapters: 4,
    passages: 13,
    category: 'Folktales & Legends',
    languages: ['English', 'Yorùbá', 'Igbo', 'Hausa', 'Kiswahili'],
    image: landscape(
      'v5-m-games-800_6da25d57.webp', 'v5-m-games_8c917f97.webp',
      'A boy placing a stone on a miniature storybook landscape with a tree and stream',
    ),
    story: {
      en: [
        ['The slowest promise', 'Tortoise promised to bring water to the other animals before the sun went down. He walked slowly, one step at a time. He did not stop to rest or play. When he arrived at the well, the sun was still high. Everyone drank and thanked the slow, steady tortoise.'],
      ],
    },
  },
];

export const HERITAGE_VERSION = 'V22.0';

export function heritageTotals(books = BOOKS) {
  return {
    books: books.length,
    chapters: books.reduce((sum, book) => sum + book.chapters, 0),
    passages: books.reduce((sum, book) => sum + book.passages, 0),
  };
}

export function ageBookCounts(books = BOOKS) {
  return Object.fromEntries(AGE_GROUPS.map((group) => [
    group.age,
    books.filter((book) => book.age === group.age).length,
  ]));
}

export function bookMetaLabel(book) {
  return `${book.chapters} Chapters · ${book.category}`;
}

export function ageCountLabel(count, total = count) {
  return `${count} / ${total} · Available to read`;
}

export function catalogueLabel(count) {
  return `${count} · Catalogue`;
}

export function statsLine(totals = heritageTotals()) {
  return `${HERITAGE_VERSION} · ${totals.books} Books · ${totals.chapters} Chapters · ${totals.passages} Passages`;
}

export function filterHeritageBooks(books = BOOKS, filters = {}) {
  const age = AGE_GROUPS.some((group) => group.age === filters.age) ? filters.age : '';
  const language = filters.language ? languageLabelFor(filters.language) : '';
  return books.filter((book) => {
    if (age && book.age !== age) return false;
    if (language && !book.languages.includes(language)) return false;
    return true;
  });
}

// The reading dialog uses the reader's language when the book has a passage in
// it, and falls back to English otherwise. Returns { code, label, passages }.
export function readingFor(book, preferredLanguage = 'en') {
  const code = languageCodeFor(preferredLanguage);
  if (book.story?.[code]?.length) {
    return { code, label: LANGUAGE_LABELS[code], passages: book.story[code] };
  }
  return { code: 'en', label: LANGUAGE_LABELS.en, passages: book.story?.en || [] };
}

export function findBook(id, books = BOOKS) {
  return books.find((book) => book.id === id) || null;
}
