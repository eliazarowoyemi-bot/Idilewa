/**
 * Idilewa stage syllabus.
 *
 * The old path rotated twenty phrases every twenty stages. This module builds
 * an expanding spiral instead: forty themed worlds, sixteen grammar focuses and
 * a bank of proverbs, riddles and alo. A stage selects its own theme, grammar
 * focus and reading form deterministically, and the cycle number keeps every
 * later visit distinct. Nothing here touches the DOM, so the syllabus can be
 * tested directly.
 */

import { getPronunciationGuide } from './legacyLearningEngine.js';

export const LANGUAGES = ['Yorùbá', 'Igbo', 'Hausa', 'Swahili'];

const THEMES = [
  {
    id: 'greetings',
    title: 'Greetings & Respect',
    icon: '🤝',
    words: {
      'Yorùbá': [['Ẹ káàárọ̀', 'Good morning', '☀️'], ['Ẹ káàsán', 'Good afternoon', '🌤️'], ['Ẹ kú àbọ̀', 'Welcome back', '🏡']],
      Igbo: [['Ụtụtụ ọma', 'Good morning', '☀️'], ['Ehihie ọma', 'Good afternoon', '🌤️'], ['Nnọọ', 'Welcome', '🏡']],
      Hausa: [['Ina kwana', 'Good morning', '☀️'], ['Barka da rana', 'Good afternoon', '🌤️'], ['Barka da zuwa', 'Welcome', '🏡']],
      Swahili: [['Habari za asubuhi', 'Good morning', '☀️'], ['Habari za mchana', 'Good afternoon', '🌤️'], ['Karibu', 'Welcome', '🏡']],
    },
  },
  {
    id: 'sounds',
    title: 'Sounds & Pronunciation',
    icon: '🎧',
    words: {
      'Yorùbá': [['Ṣeré', 'Play', '🎲'], ['Ọ̀rẹ́', 'Friend', '🫂'], ['Ẹ̀kọ́', 'Lesson', '📚']],
      Igbo: [['Ọma', 'Good', '👍'], ['Ụlọ', 'House', '🏠'], ['Ịhụnanya', 'Love', '❤️']],
      Hausa: [['Ɗaki', 'Room', '🚪'], ['Ƙofa', 'Door', '🚪'], ['Ɓera', 'Mouse', '🐭']],
      Swahili: [['Safari', 'Journey', '🧭'], ['Karibu', 'Welcome', '🤝'], ['Asante', 'Thank you', '🙏']],
    },
  },
  {
    id: 'introductions',
    title: 'Introducing Yourself',
    icon: '👋',
    words: {
      'Yorùbá': [['Orúkọ mi ni Adé', 'My name is Ade', '🙋🏿'], ['Ọ̀rẹ́ mi', 'My friend', '🫂'], ['Ẹ káàbọ̀', 'Welcome', '🏡']],
      Igbo: [['Aha m bụ Ada', 'My name is Ada', '🙋🏿'], ['Nwanne m', 'My sibling', '🫂'], ['Nnọọ', 'Welcome', '🏡']],
      Hausa: [['Sunana Amina', 'My name is Amina', '🙋🏿'], ['Abokina', 'My friend', '🫂'], ['Barka da zuwa', 'Welcome', '🏡']],
      Swahili: [['Jina langu ni Asha', 'My name is Asha', '🙋🏿'], ['Rafiki yangu', 'My friend', '🫂'], ['Karibu', 'Welcome', '🏡']],
    },
  },
  {
    id: 'family',
    title: 'Family & Relationships',
    icon: '👨‍👩‍👧',
    words: {
      'Yorùbá': [['Ìyá', 'Mother', '👩🏿'], ['Bàbá', 'Father', '👨🏿'], ['Ọmọ', 'Child', '🧒🏿']],
      Igbo: [['Nne', 'Mother', '👩🏿'], ['Nna', 'Father', '👨🏿'], ['Nwa', 'Child', '🧒🏿']],
      Hausa: [['Uwa', 'Mother', '👩🏿'], ['Uba', 'Father', '👨🏿'], ['Yaro', 'Child', '🧒🏿']],
      Swahili: [['Mama', 'Mother', '👩🏿'], ['Baba', 'Father', '👨🏿'], ['Mtoto', 'Child', '🧒🏿']],
    },
  },
  {
    id: 'numbers',
    title: 'Numbers & Counting',
    icon: '🔢',
    words: {
      'Yorùbá': [['Ọ̀kan', 'One', '1️⃣'], ['Èjì', 'Two', '2️⃣'], ['Ẹ̀ta', 'Three', '3️⃣']],
      Igbo: [['Otu', 'One', '1️⃣'], ['Abụọ', 'Two', '2️⃣'], ['Atọ', 'Three', '3️⃣']],
      Hausa: [['Ɗaya', 'One', '1️⃣'], ['Biyu', 'Two', '2️⃣'], ['Uku', 'Three', '3️⃣']],
      Swahili: [['Moja', 'One', '1️⃣'], ['Mbili', 'Two', '2️⃣'], ['Tatu', 'Three', '3️⃣']],
    },
  },
  {
    id: 'colours',
    title: 'Colours & Descriptions',
    icon: '🎨',
    words: {
      'Yorùbá': [['Pupa', 'Red', '🔴'], ['Funfun', 'White', '⚪'], ['Dúdú', 'Black', '⚫']],
      Igbo: [['Uhie', 'Red', '🔴'], ['Ọcha', 'White', '⚪'], ['Ojii', 'Black', '⚫']],
      Hausa: [['Ja', 'Red', '🔴'], ['Fari', 'White', '⚪'], ['Baƙi', 'Black', '⚫']],
      Swahili: [['Nyekundu', 'Red', '🔴'], ['Nyeupe', 'White', '⚪'], ['Nyeusi', 'Black', '⚫']],
    },
  },
  {
    id: 'food',
    title: 'Food & Meals',
    icon: '🥘',
    words: {
      'Yorùbá': [['Oúnjẹ', 'Food', '🍲'], ['Ìrẹsì', 'Rice', '🍚'], ['Ẹ̀wà', 'Beans', '🫘']],
      Igbo: [['Nri', 'Food', '🍲'], ['Osikapa', 'Rice', '🍚'], ['Agwa', 'Beans', '🫘']],
      Hausa: [['Abinci', 'Food', '🍲'], ['Shinkafa', 'Rice', '🍚'], ['Wake', 'Beans', '🫘']],
      Swahili: [['Chakula', 'Food', '🍲'], ['Wali', 'Rice', '🍚'], ['Maharage', 'Beans', '🫘']],
    },
  },
  {
    id: 'home',
    title: 'Home & Everyday Objects',
    icon: '🏡',
    words: {
      'Yorùbá': [['Ilé', 'House', '🏠'], ['Ilẹ̀kùn', 'Door', '🚪'], ['Àga', 'Chair', '🪑']],
      Igbo: [['Ụlọ', 'House', '🏠'], ['Ọnụ ụzọ', 'Door', '🚪'], ['Oche', 'Chair', '🪑']],
      Hausa: [['Gida', 'House', '🏠'], ['Ƙofa', 'Door', '🚪'], ['Kujera', 'Chair', '🪑']],
      Swahili: [['Nyumba', 'House', '🏠'], ['Mlango', 'Door', '🚪'], ['Kiti', 'Chair', '🪑']],
    },
  },
  {
    id: 'animals',
    title: 'Animals & Nature',
    icon: '🐘',
    words: {
      'Yorùbá': [['Ajá', 'Dog', '🐕'], ['Ológbò', 'Cat', '🐈'], ['Ẹyẹ', 'Bird', '🐦']],
      Igbo: [['Nkịta', 'Dog', '🐕'], ['Pusi', 'Cat', '🐈'], ['Nnụnụ', 'Bird', '🐦']],
      Hausa: [['Kare', 'Dog', '🐕'], ['Kyanwa', 'Cat', '🐈'], ['Tsuntsu', 'Bird', '🐦']],
      Swahili: [['Mbwa', 'Dog', '🐕'], ['Paka', 'Cat', '🐈'], ['Ndege', 'Bird', '🐦']],
    },
  },
  {
    id: 'body',
    title: 'Body & Wellbeing',
    icon: '❤️',
    words: {
      'Yorùbá': [['Orí', 'Head', '🧠'], ['Ojú', 'Eye', '👁️'], ['Ọwọ́', 'Hand', '✋']],
      Igbo: [['Isi', 'Head', '🧠'], ['Anya', 'Eye', '👁️'], ['Aka', 'Hand', '✋']],
      Hausa: [['Kai', 'Head', '🧠'], ['Ido', 'Eye', '👁️'], ['Hannu', 'Hand', '✋']],
      Swahili: [['Kichwa', 'Head', '🧠'], ['Jicho', 'Eye', '👁️'], ['Mkono', 'Hand', '✋']],
    },
  },
  {
    id: 'actions',
    title: 'Actions & Verbs',
    icon: '🏃',
    words: {
      'Yorùbá': [['Rìn', 'Walk', '🚶🏿'], ['Sáré', 'Run', '🏃🏿'], ['Jẹun', 'Eat', '🍽️']],
      Igbo: [['Ije', 'Walk', '🚶🏿'], ['Gba ọsọ', 'Run', '🏃🏿'], ['Rie', 'Eat', '🍽️']],
      Hausa: [['Tafiya', 'Walk', '🚶🏿'], ['Gudu', 'Run', '🏃🏿'], ['Ci', 'Eat', '🍽️']],
      Swahili: [['Kutembea', 'Walk', '🚶🏿'], ['Kukimbia', 'Run', '🏃🏿'], ['Kula', 'Eat', '🍽️']],
    },
  },
  {
    id: 'time',
    title: 'Time & Routines',
    icon: '⏰',
    words: {
      'Yorùbá': [['Òní', 'Today', '📅'], ['Ọ̀la', 'Tomorrow', '🌅'], ['Àárọ̀', 'Morning', '☀️']],
      Igbo: [['Taa', 'Today', '📅'], ['Echi', 'Tomorrow', '🌅'], ['Ụtụtụ', 'Morning', '☀️']],
      Hausa: [['Yau', 'Today', '📅'], ['Gobe', 'Tomorrow', '🌅'], ['Safiya', 'Morning', '☀️']],
      Swahili: [['Leo', 'Today', '📅'], ['Kesho', 'Tomorrow', '🌅'], ['Asubuhi', 'Morning', '☀️']],
    },
  },
  {
    id: 'places',
    title: 'Places & Directions',
    icon: '🗺️',
    words: {
      'Yorùbá': [['Ọjà', 'Market', '🛍️'], ['Ilé-ìwé', 'School', '🏫'], ['Ọ̀nà', 'Road', '🛣️']],
      Igbo: [['Ahịa', 'Market', '🛍️'], ['Ụlọ akwụkwọ', 'School', '🏫'], ['Okporo ụzọ', 'Road', '🛣️']],
      Hausa: [['Kasuwa', 'Market', '🛍️'], ['Makaranta', 'School', '🏫'], ['Hanya', 'Road', '🛣️']],
      Swahili: [['Soko', 'Market', '🛍️'], ['Shule', 'School', '🏫'], ['Barabara', 'Road', '🛣️']],
    },
  },
  {
    id: 'questions',
    title: 'Questions & Answers',
    icon: '❓',
    words: {
      'Yorùbá': [['Kí ni?', 'What?', '❔'], ['Níbo?', 'Where?', '📍'], ['Ta ni?', 'Who?', '🙋🏿']],
      Igbo: [['Gịnị?', 'What?', '❔'], ['Ebee?', 'Where?', '📍'], ['Onye?', 'Who?', '🙋🏿']],
      Hausa: [['Me?', 'What?', '❔'], ['Ina?', 'Where?', '📍'], ['Wa?', 'Who?', '🙋🏿']],
      Swahili: [['Nini?', 'What?', '❔'], ['Wapi?', 'Where?', '📍'], ['Nani?', 'Who?', '🙋🏿']],
    },
  },
  {
    id: 'reading',
    title: 'Reading Comprehension',
    icon: '📖',
    words: {
      'Yorùbá': [['Ìwé', 'Book', '📕'], ['Ìtàn', 'Story', '📖'], ['Ọ̀rọ̀', 'Word', '🔤']],
      Igbo: [['Akwụkwọ', 'Book', '📕'], ['Akụkọ', 'Story', '📖'], ['Okwu', 'Word', '🔤']],
      Hausa: [['Littafi', 'Book', '📕'], ['Labari', 'Story', '📖'], ['Kalma', 'Word', '🔤']],
      Swahili: [['Kitabu', 'Book', '📕'], ['Hadithi', 'Story', '📖'], ['Neno', 'Word', '🔤']],
    },
  },
  {
    id: 'writing',
    title: 'Writing Practice',
    icon: '✍️',
    words: {
      'Yorùbá': [['Kọ̀wé', 'Write', '✍️'], ['Lẹ́tà', 'Letter', '✉️'], ['Bébà', 'Paper', '📄']],
      Igbo: [['Dee', 'Write', '✍️'], ['Akwụkwọ ozi', 'Letter', '✉️'], ['Akwụkwọ', 'Paper', '📄']],
      Hausa: [['Rubuta', 'Write', '✍️'], ['Wasiƙa', 'Letter', '✉️'], ['Takarda', 'Paper', '📄']],
      Swahili: [['Andika', 'Write', '✍️'], ['Barua', 'Letter', '✉️'], ['Karatasi', 'Paper', '📄']],
    },
  },
  {
    id: 'listening',
    title: 'Listening Comprehension',
    icon: '🔊',
    words: {
      'Yorùbá': [['Gbọ́', 'Listen', '👂🏿'], ['Ohùn', 'Voice', '🗣️'], ['Orin', 'Song', '🎵']],
      Igbo: [['Gee ntị', 'Listen', '👂🏿'], ['Olu', 'Voice', '🗣️'], ['Abụ', 'Song', '🎵']],
      Hausa: [['Saurara', 'Listen', '👂🏿'], ['Murya', 'Voice', '🗣️'], ['Waƙa', 'Song', '🎵']],
      Swahili: [['Sikiliza', 'Listen', '👂🏿'], ['Sauti', 'Voice', '🗣️'], ['Wimbo', 'Song', '🎵']],
    },
  },
  {
    id: 'speaking',
    title: 'Speaking & Courtesy',
    icon: '🎤',
    words: {
      'Yorùbá': [['Sọ̀rọ̀', 'Speak', '🗣️'], ['Ẹ jọ̀ọ́', 'Please', '🙏'], ['Ẹ ṣé', 'Thank you', '🙏']],
      Igbo: [['Kwuo okwu', 'Speak', '🗣️'], ['Biko', 'Please', '🙏'], ['Daalụ', 'Thank you', '🙏']],
      Hausa: [['Yi magana', 'Speak', '🗣️'], ['Don Allah', 'Please', '🙏'], ['Na gode', 'Thank you', '🙏']],
      Swahili: [['Zungumza', 'Speak', '🗣️'], ['Tafadhali', 'Please', '🙏'], ['Asante', 'Thank you', '🙏']],
    },
  },
  {
    id: 'proverbs',
    title: 'Proverbs & Wisdom',
    icon: '📜',
    words: {
      'Yorùbá': [['Òwe', 'Proverb', '📜'], ['Ọgbọ́n', 'Wisdom', '🧠'], ['Àgbà', 'Elder', '🧓🏿']],
      Igbo: [['Ilu', 'Proverb', '📜'], ['Amamihe', 'Wisdom', '🧠'], ['Okenye', 'Elder', '🧓🏿']],
      Hausa: [['Karin magana', 'Proverb', '📜'], ['Hikima', 'Wisdom', '🧠'], ['Dattijo', 'Elder', '🧓🏿']],
      Swahili: [['Mithali', 'Proverb', '📜'], ['Hekima', 'Wisdom', '🧠'], ['Mzee', 'Elder', '🧓🏿']],
    },
  },
  {
    id: 'alo',
    title: 'Alo & Storytelling',
    icon: '🌙',
    words: {
      'Yorùbá': [['Àlọ́', 'Folktale', '🌙'], ['Ìjàpá', 'Tortoise', '🐢'], ['Òṣùpá', 'Moon', '🌕']],
      Igbo: [['Akụkọ ifo', 'Folktale', '🌙'], ['Mbe', 'Tortoise', '🐢'], ['Ọnwa', 'Moon', '🌕']],
      Hausa: [['Tatsuniya', 'Folktale', '🌙'], ['Kunkuru', 'Tortoise', '🐢'], ['Wata', 'Moon', '🌕']],
      Swahili: [['Hadithi ya ngano', 'Folktale', '🌙'], ['Kobe', 'Tortoise', '🐢'], ['Mwezi', 'Moon', '🌕']],
    },
  },
  {
    id: 'poetry',
    title: 'Poetry & Oríkì',
    icon: '🪶',
    words: {
      'Yorùbá': [['Oríkì', 'Praise poem', '🪶'], ['Ewì', 'Poem', '📝'], ['Orúkọ', 'Name', '🏷️']],
      Igbo: [['Abụ otito', 'Praise poem', '🪶'], ['Uri', 'Poem', '📝'], ['Aha', 'Name', '🏷️']],
      Hausa: [['Waƙar yabo', 'Praise poem', '🪶'], ['Waƙa', 'Poem', '📝'], ['Suna', 'Name', '🏷️']],
      Swahili: [['Shairi la sifa', 'Praise poem', '🪶'], ['Shairi', 'Poem', '📝'], ['Jina', 'Name', '🏷️']],
    },
  },
  {
    id: 'songs',
    title: 'Songs & Drums',
    icon: '🥁',
    words: {
      'Yorùbá': [['Orin', 'Song', '🎵'], ['Ìlù', 'Drum', '🥁'], ['Jó', 'Dance', '💃🏿']],
      Igbo: [['Abụ', 'Song', '🎵'], ['Igba', 'Drum', '🥁'], ['Egwu', 'Dance', '💃🏿']],
      Hausa: [['Waƙa', 'Song', '🎵'], ['Ganga', 'Drum', '🥁'], ['Rawa', 'Dance', '💃🏿']],
      Swahili: [['Wimbo', 'Song', '🎵'], ['Ngoma', 'Drum', '🥁'], ['Dansi', 'Dance', '💃🏿']],
    },
  },
  {
    id: 'market',
    title: 'Market & Money',
    icon: '🛍️',
    words: {
      'Yorùbá': [['Ra', 'Buy', '🛒'], ['Tà', 'Sell', '💰'], ['Owó', 'Money', '💵']],
      Igbo: [['Zụta', 'Buy', '🛒'], ['Ree', 'Sell', '💰'], ['Ego', 'Money', '💵']],
      Hausa: [['Saya', 'Buy', '🛒'], ['Sayar', 'Sell', '💰'], ['Kuɗi', 'Money', '💵']],
      Swahili: [['Nunua', 'Buy', '🛒'], ['Uza', 'Sell', '💰'], ['Pesa', 'Money', '💵']],
    },
  },
  {
    id: 'travel',
    title: 'Travel & Transport',
    icon: '🧭',
    words: {
      'Yorùbá': [['Ìrìnàjò', 'Journey', '🧭'], ['Ìlú', 'Town', '🏘️'], ['Ọ̀nà', 'Road', '🛣️']],
      Igbo: [['Njem', 'Journey', '🧭'], ['Obodo', 'Town', '🏘️'], ['Okporo ụzọ', 'Road', '🛣️']],
      Hausa: [['Tafiya', 'Journey', '🧭'], ['Gari', 'Town', '🏘️'], ['Hanya', 'Road', '🛣️']],
      Swahili: [['Safari', 'Journey', '🧭'], ['Mji', 'Town', '🏘️'], ['Barabara', 'Road', '🛣️']],
    },
  },
  {
    id: 'health',
    title: 'Health & Medicine',
    icon: '🌿',
    words: {
      'Yorùbá': [['Àlàáfíà', 'Health', '💚'], ['Oògùn', 'Medicine', '💊'], ['Ewé', 'Leaf', '🌿']],
      Igbo: [['Ahụike', 'Health', '💚'], ['Ọgwụ', 'Medicine', '💊'], ['Akwụkwọ', 'Leaf', '🌿']],
      Hausa: [['Lafiya', 'Health', '💚'], ['Magani', 'Medicine', '💊'], ['Ganye', 'Leaf', '🌿']],
      Swahili: [['Afya', 'Health', '💚'], ['Dawa', 'Medicine', '💊'], ['Jani', 'Leaf', '🌿']],
    },
  },
  {
    id: 'weather',
    title: 'Weather & Seasons',
    icon: '🌦️',
    words: {
      'Yorùbá': [['Òjò', 'Rain', '🌧️'], ['Oòrùn', 'Sun', '☀️'], ['Afẹ́fẹ́', 'Wind', '🌬️']],
      Igbo: [['Mmiri ozuzo', 'Rain', '🌧️'], ['Anyanwụ', 'Sun', '☀️'], ['Ifufe', 'Wind', '🌬️']],
      Hausa: [['Ruwan sama', 'Rain', '🌧️'], ['Rana', 'Sun', '☀️'], ['Iska', 'Wind', '🌬️']],
      Swahili: [['Mvua', 'Rain', '🌧️'], ['Jua', 'Sun', '☀️'], ['Upepo', 'Wind', '🌬️']],
    },
  },
  {
    id: 'school',
    title: 'School & Learning',
    icon: '🏫',
    words: {
      'Yorùbá': [['Olùkọ́', 'Teacher', '🧑🏿‍🏫'], ['Akẹ́kọ̀ọ́', 'Pupil', '🧑🏿‍🎓'], ['Ẹ̀kọ́', 'Lesson', '📚']],
      Igbo: [['Onye nkuzi', 'Teacher', '🧑🏿‍🏫'], ['Nwa akwụkwọ', 'Pupil', '🧑🏿‍🎓'], ['Ihe ọmụmụ', 'Lesson', '📚']],
      Hausa: [['Malami', 'Teacher', '🧑🏿‍🏫'], ['Ɗalibi', 'Pupil', '🧑🏿‍🎓'], ['Darasi', 'Lesson', '📚']],
      Swahili: [['Mwalimu', 'Teacher', '🧑🏿‍🏫'], ['Mwanafunzi', 'Pupil', '🧑🏿‍🎓'], ['Somo', 'Lesson', '📚']],
    },
  },
  {
    id: 'work',
    title: 'Work & Craft',
    icon: '🛠️',
    words: {
      'Yorùbá': [['Iṣẹ́', 'Work', '🛠️'], ['Àgbẹ̀', 'Farmer', '🌾'], ['Ìṣẹ́ ọwọ́', 'Craft', '🧶']],
      Igbo: [['Ọrụ', 'Work', '🛠️'], ['Onye ọrụ ugbo', 'Farmer', '🌾'], ['Ọrụ aka', 'Craft', '🧶']],
      Hausa: [['Aiki', 'Work', '🛠️'], ['Manomi', 'Farmer', '🌾'], ["Sana'a", 'Craft', '🧶']],
      Swahili: [['Kazi', 'Work', '🛠️'], ['Mkulima', 'Farmer', '🌾'], ['Ufundi', 'Craft', '🧶']],
    },
  },
  {
    id: 'community',
    title: 'Community & Leadership',
    icon: '🤲🏿',
    words: {
      'Yorùbá': [['Àwùjọ', 'Community', '🤲🏿'], ['Olorí', 'Leader', '🧑🏿‍⚖️'], ['Àlàáfíà', 'Peace', '🕊️']],
      Igbo: [['Obodo', 'Community', '🤲🏿'], ['Onye ndu', 'Leader', '🧑🏿‍⚖️'], ['Udo', 'Peace', '🕊️']],
      Hausa: [["Al'umma", 'Community', '🤲🏿'], ['Shugaba', 'Leader', '🧑🏿‍⚖️'], ['Aminci', 'Peace', '🕊️']],
      Swahili: [['Jamii', 'Community', '🤲🏿'], ['Kiongozi', 'Leader', '🧑🏿‍⚖️'], ['Amani', 'Peace', '🕊️']],
    },
  },
  {
    id: 'ceremony',
    title: 'Festivals & Ceremony',
    icon: '🎉',
    words: {
      'Yorùbá': [['Àjọ̀dún', 'Festival', '🎉'], ['Jó', 'Dance', '💃🏿'], ['Oúnjẹ', 'Food', '🍲']],
      Igbo: [['Emume', 'Festival', '🎉'], ['Egwu', 'Dance', '💃🏿'], ['Nri', 'Food', '🍲']],
      Hausa: [['Biki', 'Festival', '🎉'], ['Rawa', 'Dance', '💃🏿'], ['Abinci', 'Food', '🍲']],
      Swahili: [['Sherehe', 'Festival', '🎉'], ['Dansi', 'Dance', '💃🏿'], ['Chakula', 'Food', '🍲']],
    },
  },
  {
    id: 'royalty',
    title: 'Royalty & Chieftaincy',
    icon: '👑',
    words: {
      'Yorùbá': [['Ọba', 'King', '👑'], ['Ayaba', 'Queen', '👸🏿'], ['Adé', 'Crown', '👑']],
      Igbo: [['Eze', 'King', '👑'], ['Nwunye eze', 'Queen', '👸🏿'], ['Okpueze', 'Crown', '👑']],
      Hausa: [['Sarki', 'King', '👑'], ['Sarauniya', 'Queen', '👸🏿'], ['Kambi', 'Crown', '👑']],
      Swahili: [['Mfalme', 'King', '👑'], ['Malkia', 'Queen', '👸🏿'], ['Taji', 'Crown', '👑']],
    },
  },
  {
    id: 'history',
    title: 'History & Ancestors',
    icon: '🏺',
    words: {
      'Yorùbá': [['Ìtàn', 'History', '🏺'], ['Bàbá ńlá', 'Ancestor', '🧓🏿'], ['Àtijọ́', 'Old', '⏳']],
      Igbo: [['Akụkọ ihe mere eme', 'History', '🏺'], ['Nna nna', 'Ancestor', '🧓🏿'], ['Oge ochie', 'Old', '⏳']],
      Hausa: [['Tarihi', 'History', '🏺'], ['Kaka', 'Ancestor', '🧓🏿'], ['Tsoho', 'Old', '⏳']],
      Swahili: [['Historia', 'History', '🏺'], ['Babu', 'Ancestor', '🧓🏿'], ['Zamani', 'Old', '⏳']],
    },
  },
  {
    id: 'geography',
    title: 'Geography & Land',
    icon: '🌍',
    words: {
      'Yorùbá': [['Odò', 'River', '🏞️'], ['Òkè', 'Hill', '⛰️'], ['Ilẹ̀', 'Land', '🌍']],
      Igbo: [['Osimiri', 'River', '🏞️'], ['Ugwu', 'Hill', '⛰️'], ['Ala', 'Land', '🌍']],
      Hausa: [['Kogi', 'River', '🏞️'], ['Dutse', 'Hill', '⛰️'], ['Ƙasa', 'Land', '🌍']],
      Swahili: [['Mto', 'River', '🏞️'], ['Mlima', 'Hill', '⛰️'], ['Ardhi', 'Land', '🌍']],
    },
  },
  {
    id: 'diaspora',
    title: 'Diaspora & Return',
    icon: '✈️',
    words: {
      'Yorùbá': [['Ìlú òkèèrè', 'Abroad', '✈️'], ['Padà', 'Return', '↩️'], ['Ẹbí', 'Family', '👨‍👩‍👧']],
      Igbo: [['Mba ọzọ', 'Abroad', '✈️'], ['Laghachi', 'Return', '↩️'], ['Ezinụlọ', 'Family', '👨‍👩‍👧']],
      Hausa: [['Waje', 'Abroad', '✈️'], ['Komawa', 'Return', '↩️'], ['Iyali', 'Family', '👨‍👩‍👧']],
      Swahili: [["Ng'ambo", 'Abroad', '✈️'], ['Rudi', 'Return', '↩️'], ['Familia', 'Family', '👨‍👩‍👧']],
    },
  },
  {
    id: 'architecture',
    title: 'Architecture & Building',
    icon: '🏛️',
    words: {
      'Yorùbá': [['Ilé', 'House', '🏠'], ['Ògiri', 'Wall', '🧱'], ['Òrùlé', 'Roof', '🏠']],
      Igbo: [['Ụlọ', 'House', '🏠'], ['Mgbidi', 'Wall', '🧱'], ['Elu ụlọ', 'Roof', '🏠']],
      Hausa: [['Gida', 'House', '🏠'], ['Bango', 'Wall', '🧱'], ['Rufi', 'Roof', '🏠']],
      Swahili: [['Nyumba', 'House', '🏠'], ['Ukuta', 'Wall', '🧱'], ['Paa', 'Roof', '🏠']],
    },
  },
  {
    id: 'identity',
    title: 'Identity & Belonging',
    icon: '🫶🏿',
    words: {
      'Yorùbá': [['Orúkọ', 'Name', '🏷️'], ['Èdè', 'Language', '🗣️'], ['Ilé', 'Home', '🏡']],
      Igbo: [['Aha', 'Name', '🏷️'], ['Asụsụ', 'Language', '🗣️'], ['Ụlọ', 'Home', '🏡']],
      Hausa: [['Suna', 'Name', '🏷️'], ['Harshe', 'Language', '🗣️'], ['Gida', 'Home', '🏡']],
      Swahili: [['Jina', 'Name', '🏷️'], ['Lugha', 'Language', '🗣️'], ['Nyumbani', 'Home', '🏡']],
    },
  },
  {
    id: 'masquerade',
    title: 'Masquerade & Performance',
    icon: '🎭',
    words: {
      'Yorùbá': [['Egúngún', 'Masquerade', '🎭'], ['Jó', 'Dance', '💃🏿'], ['Àjọ̀dún', 'Festival', '🎉']],
      Igbo: [['Mmanwu', 'Masquerade', '🎭'], ['Egwu', 'Dance', '💃🏿'], ['Emume', 'Festival', '🎉']],
      Hausa: [['Bikin gargajiya', 'Traditional festival', '🎉'], ['Rawa', 'Dance', '💃🏿'], ['Kaho', 'Horn', '📯']],
      Swahili: [['Kinyago', 'Mask', '🎭'], ['Dansi', 'Dance', '💃🏿'], ['Sherehe', 'Festival', '🎉']],
    },
  },
  {
    id: 'craft',
    title: 'Beadwork & Craft',
    icon: '🧶',
    words: {
      'Yorùbá': [['Ìlẹ̀kẹ̀', 'Bead', '📿'], ['Ìṣẹ́ ọwọ́', 'Handwork', '🧶'], ['Àwòrán', 'Picture', '🖼️']],
      Igbo: [['Ihe ịchọ mma', 'Jewellery', '📿'], ['Ọrụ aka', 'Handwork', '🧶'], ['Ihe osise', 'Picture', '🖼️']],
      Hausa: [['Kwalliya', 'Adornment', '📿'], ["Sana'ar hannu", 'Handwork', '🧶'], ['Hoto', 'Picture', '🖼️']],
      Swahili: [['Shanga', 'Bead', '📿'], ['Ufundi', 'Handwork', '🧶'], ['Picha', 'Picture', '🖼️']],
    },
  },
  {
    id: 'mythology',
    title: 'Mythology & Spirit',
    icon: '✨',
    words: {
      'Yorùbá': [['Ẹ̀mí', 'Spirit', '✨'], ['Ìtàn àtijọ́', 'Myth', '📜'], ['Òru', 'Night', '🌙']],
      Igbo: [['Mmụọ', 'Spirit', '✨'], ['Akụkọ ifo', 'Myth', '📜'], ['Abalị', 'Night', '🌙']],
      Hausa: [['Ruhi', 'Spirit', '✨'], ['Tatsuniya', 'Myth', '📜'], ['Dare', 'Night', '🌙']],
      Swahili: [['Roho', 'Spirit', '✨'], ['Hadithi', 'Myth', '📜'], ['Usiku', 'Night', '🌙']],
    },
  },
  {
    id: 'governance',
    title: 'Governance & Law',
    icon: '⚖️',
    words: {
      'Yorùbá': [['Òfin', 'Law', '⚖️'], ['Olórí', 'Chief', '🧑🏿‍⚖️'], ['Ìgbìmọ̀', 'Council', '🏛️']],
      Igbo: [['Iwu', 'Law', '⚖️'], ['Onye isi', 'Chief', '🧑🏿‍⚖️'], ['Kansụl', 'Council', '🏛️']],
      Hausa: [['Doka', 'Law', '⚖️'], ['Sarki', 'Chief', '🧑🏿‍⚖️'], ['Majalisa', 'Council', '🏛️']],
      Swahili: [['Sheria', 'Law', '⚖️'], ['Chifu', 'Chief', '🧑🏿‍⚖️'], ['Baraza', 'Council', '🏛️']],
    },
  },
];

const GRAMMAR_FOCUSES = [
  {
    id: 'present',
    label: 'Present tense',
    icon: '⏱️',
    examples: {
      'Yorùbá': ['Mo ń rìn', 'I am walking', 'The particle ń marks an action happening now.'],
      Igbo: ['Ana m ije', 'I am walking', 'Na- marks an action in progress.'],
      Hausa: ['Ina tafiya', 'I am walking', 'Ina + verb describes what is happening now.'],
      Swahili: ['Ninatembea', 'I am walking', 'Ni- (I) + -na- (present) + tembea.'],
    },
  },
  {
    id: 'past',
    label: 'Past tense',
    icon: '🕰️',
    examples: {
      'Yorùbá': ['Mo ti lọ', 'I have gone', 'Ti marks a completed action.'],
      Igbo: ['Agara m', 'I went', 'The -ra- form points to a completed action.'],
      Hausa: ['Na tafi', 'I went', 'Na marks a completed action in the past.'],
      Swahili: ['Nilitembea', 'I walked', 'Ni- + -li- (past) + tembea.'],
    },
  },
  {
    id: 'future',
    label: 'Future tense',
    icon: '🌅',
    examples: {
      'Yorùbá': ['Mo máa lọ', 'I will go', 'Máa points forward to a later action.'],
      Igbo: ['Aga m aga', 'I will go', 'Ga marks a future action.'],
      Hausa: ['Zan tafi', 'I will go', 'Za- marks the future.'],
      Swahili: ['Nitakwenda', 'I will go', 'Ni- + -ta- (future) + kwenda.'],
    },
  },
  {
    id: 'negative',
    label: 'Negation',
    icon: '🚫',
    examples: {
      'Yorùbá': ['Mi ò lọ', 'I did not go', 'Ò changes an affirmative sentence into a negative one.'],
      Igbo: ['Agaghị m aga', 'I will not go', 'ghị marks the negative future.'],
      Hausa: ['Ba zan tafi ba', 'I will not go', 'Ba ... ba wraps a negative sentence.'],
      Swahili: ['Sitakwenda', 'I will not go', 'Si- is the negative subject prefix.'],
    },
  },
  {
    id: 'question',
    label: 'Questions',
    icon: '❓',
    examples: {
      'Yorùbá': ['Ṣé o ń lọ?', 'Are you going?', 'Ṣé opens a yes-or-no question.'],
      Igbo: ['Ị na-aga?', 'Are you going?', 'A rising pattern and ị mark the question.'],
      Hausa: ['Kana tafiya?', 'Are you going?', 'Word order and intonation carry the question.'],
      Swahili: ['Unaenda?', 'Are you going?', 'The final -a rises in a yes-or-no question.'],
    },
  },
  {
    id: 'command',
    label: 'Commands',
    icon: '📣',
    examples: {
      'Yorùbá': ['Wá', 'Come', 'A short verb is a direct command.'],
      Igbo: ['Bịa', 'Come', 'The verb stands alone as a command.'],
      Hausa: ['Zo', 'Come', 'The imperative is a short verb form.'],
      Swahili: ['Njoo', 'Come', 'The imperative is a direct verb form.'],
    },
  },
  {
    id: 'adjective',
    label: 'Adjectives',
    icon: '🎨',
    examples: {
      'Yorùbá': ['Ilé ńlá', 'Big house', 'The adjective follows the noun.'],
      Igbo: ['Ụlọ ukwu', 'Big house', 'The adjective follows the noun.'],
      Hausa: ['Babban gida', 'Big house', 'The adjective agrees with the noun.'],
      Swahili: ['Nyumba kubwa', 'Big house', 'The adjective agrees with the noun class.'],
    },
  },
  {
    id: 'pronoun',
    label: 'Pronouns',
    icon: '🙋🏿',
    examples: {
      'Yorùbá': ['Èmi', 'I', 'Èmi is the emphatic pronoun for I.'],
      Igbo: ['Mụ', 'I', 'Mụ is the emphatic pronoun for I.'],
      Hausa: ['Ni', 'I', 'Ni is the independent pronoun for I.'],
      Swahili: ['Mimi', 'I', 'Mimi is the independent pronoun for I.'],
    },
  },
  {
    id: 'possession',
    label: 'Possession',
    icon: '🤲🏿',
    examples: {
      'Yorùbá': ['Ilé mi', 'My house', 'Mi follows the noun it owns.'],
      Igbo: ['Ụlọ m', 'My house', 'm follows the noun it owns.'],
      Hausa: ['Gidana', 'My house', 'The possessive suffix -na attaches to the noun.'],
      Swahili: ['Nyumba yangu', 'My house', 'yangu agrees with the noun class.'],
    },
  },
  {
    id: 'preposition',
    label: 'Prepositions',
    icon: '📍',
    examples: {
      'Yorùbá': ['Nínú ilé', 'In the house', 'Nínú marks inside.'],
      Igbo: ["N'ime ụlọ", 'In the house', "N'ime marks inside."],
      Hausa: ['Cikin gida', 'In the house', 'Cikin marks inside.'],
      Swahili: ['Ndani ya nyumba', 'In the house', 'Ndani ya marks inside.'],
    },
  },
  {
    id: 'conjunction',
    label: 'Conjunctions',
    icon: '🔗',
    examples: {
      'Yorùbá': ['Mo rà á, mo sì jẹ ẹ́', 'I bought it and ate it', 'Sì joins two actions.'],
      Igbo: ['Azụrụ m ya, m wee rie ya', 'I bought it and ate it', 'Wee joins two actions.'],
      Hausa: ['Na saya, na ci', 'I bought it and ate it', 'The repeated subject joins two actions.'],
      Swahili: ['Nilinunua na kula', 'I bought and ate', 'Na joins two actions.'],
    },
  },
  {
    id: 'relative',
    label: 'Relative clauses',
    icon: '🧩',
    examples: {
      'Yorùbá': ['Ọmọ tí ó ń rìn', 'The child who is walking', 'Tí introduces the relative clause.'],
      Igbo: ['Nwa na-aga ije', 'The child who is walking', 'The verb phrase follows the noun directly.'],
      Hausa: ['Yaron da ke tafiya', 'The child who is walking', 'Da introduces the relative clause.'],
      Swahili: ['Mtoto anayetembea', 'The child who is walking', 'Anaye- links the relative clause to the noun.'],
    },
  },
  {
    id: 'habitual',
    label: 'Habitual actions',
    icon: '🔁',
    examples: {
      'Yorùbá': ['Mo máa ń rìn', 'I usually walk', 'Máa ń marks a habit.'],
      Igbo: ['M na-agakarị ije', 'I usually walk', 'Na- ... -rị marks a habit.'],
      Hausa: ['Nakan tafiya', 'I usually walk', 'Nakan marks a habit.'],
      Swahili: ['Huwa natembea', 'I usually walk', 'Huwa marks a habit.'],
    },
  },
  {
    id: 'comparative',
    label: 'Comparatives',
    icon: '⚖️',
    examples: {
      'Yorùbá': ['Ilé yìí tóbi ju ilé yẹn', 'This house is bigger than that one', 'Ju marks the comparison.'],
      Igbo: ['Ụlọ a buru ibu karịa nke ahụ', 'This house is bigger than that one', 'Karịa marks the comparison.'],
      Hausa: ['Wannan gida ya fi wancan girma', 'This house is bigger than that one', 'Fi marks the comparison.'],
      Swahili: ['Nyumba hii ni kubwa kuliko ile', 'This house is bigger than that one', 'Kuliko marks the comparison.'],
    },
  },
  {
    id: 'honorific',
    label: 'Respect forms',
    icon: '🙏',
    examples: {
      'Yorùbá': ['Ẹ káàárọ̀', 'Good morning (to an elder or group)', 'Ẹ is the respectful plural pronoun.'],
      Igbo: ['Ụtụtụ ọma', 'Good morning', 'A warm greeting is a sign of respect.'],
      Hausa: ['Ina kwana', 'Good morning', 'A calm greeting honours the listener.'],
      Swahili: ['Habari za asubuhi', 'Good morning', 'A full greeting is a sign of respect.'],
    },
  },
  {
    id: 'conditional',
    label: 'Conditional phrases',
    icon: '🌦️',
    examples: {
      'Yorùbá': ['Bí ó bá rọ̀jò, mo máa dúró', 'If it rains, I will wait', 'Bí ... bá introduces the condition.'],
      Igbo: ['Ọ bụrụ na mmiri zoo, m ga-eche', 'If it rains, I will wait', 'Ọ bụrụ na introduces the condition.'],
      Hausa: ['Idan an yi ruwa, zan jira', 'If it rains, I will wait', 'Idan introduces the condition.'],
      Swahili: ['Ikinyesha, nitasubiri', 'If it rains, I will wait', 'Ki- marks the condition.'],
    },
  },
];

const READING_BANK = {
  'Yorùbá': [
    { kind: 'proverb', native: 'Àgbà kì í wà lọ́jà, kí orí ọmọ tuntun wọ́', english: 'An elder is never in the market while a newborn’s head is crooked.', moral: 'Experience protects the young.' },
    { kind: 'proverb', native: 'Ọmọ tí a kò kọ́ ni yóò gbé ilé tí a kọ́ tà', english: 'The child we fail to train will sell the house we built.', moral: 'Training children protects the family.' },
    { kind: 'proverb', native: 'Ilé ni à ń wò kí a tó sọ ọmọ lórúkọ', english: 'We look at the house before naming the child.', moral: 'Context matters before a decision.' },
    { kind: 'proverb', native: 'Bí a bá ní ọ̀rẹ́, a ní ọ̀rẹ́', english: 'When we have a friend, we have a friend.', moral: 'Friendship is a shared responsibility.' },
    { kind: 'alo', native: 'Àlọ́ o! Àlọ̀! Àlọ́ mi dá fìrìgbàgbò, lórí ọ̀pá àgbàlagbà', english: 'Story time! My tale rests on the elder’s staff.', moral: 'Stories carry wisdom from elders.' },
    { kind: 'alo', native: 'Kí ni ó ń rìn kò ní ẹsẹ̀? Afẹ́fẹ́', english: 'What walks without legs? The wind.', moral: 'Riddles train careful listening.' },
    { kind: 'poem', native: 'Orin ìdílé, orin ìfẹ́', english: 'A family song, a song of love.', moral: 'Songs keep family memory.' },
    { kind: 'story', native: 'Ìjàpá gbọ́n, ṣùgbọ́n ìtàn rẹ̀ kọ́ ni òtítọ́', english: 'Tortoise is clever, but his story is not always the truth.', moral: 'Cleverness needs honesty.' },
  ],
  Igbo: [
    { kind: 'proverb', native: 'Aka aka kwọọ aka, aka eruo', english: 'Hand washes hand, hand reaches far.', moral: 'Cooperation lifts everyone.' },
    { kind: 'proverb', native: 'Onye aghala nwanne ya', english: 'Let no one abandon their sibling.', moral: 'Family loyalty endures.' },
    { kind: 'proverb', native: 'Nwa bụ ego', english: 'A child is wealth.', moral: 'Children are treasure.' },
    { kind: 'proverb', native: 'Ilu bụ mmanụ e ji eri okwu', english: 'A proverb is the oil with which words are eaten.', moral: 'Proverbs make speech wise.' },
    { kind: 'alo', native: 'Akụkọ ifo na-amalite n’abalị', english: 'Folktales begin at night.', moral: 'Stories teach by night.' },
    { kind: 'alo', native: 'Gịnị na-aga n’enweghị ụkwụ? Ifufe', english: 'What goes without legs? The wind.', moral: 'Riddles train careful listening.' },
    { kind: 'story', native: 'Mbe na-agba ọsọ, ma ọ bụghị ya na-agba ọsọ', english: 'Tortoise runs, but not always in a straight line.', moral: 'Cleverness needs patience.' },
    { kind: 'poem', native: 'Abụ obi ụtọ nke ezinụlọ', english: 'A joyful song of the family.', moral: 'Songs hold family memory.' },
  ],
  Hausa: [
    { kind: 'proverb', native: 'Komai nisan jifa, ƙasa zai dawo', english: 'However far the stone is thrown, it returns to earth.', moral: 'Actions return to their source.' },
    { kind: 'proverb', native: 'Ilimi shine gishirin duniya', english: 'Knowledge is the salt of the world.', moral: 'Education gives life value.' },
    { kind: 'proverb', native: 'A yi sannu, a yi hakuri', english: 'Be patient and endure.', moral: 'Patience carries a family through.' },
    { kind: 'proverb', native: 'Karin magana shine maganin magana', english: 'A proverb is the medicine of speech.', moral: 'Proverbs make speech wise.' },
    { kind: 'alo', native: 'Tatsuniya ta fara da dare', english: 'The folktale begins at night.', moral: 'Stories teach by night.' },
    { kind: 'alo', native: 'Me ke tafiya ba ƙafafu? Iska', english: 'What walks without legs? The wind.', moral: 'Riddles train careful listening.' },
    { kind: 'proverb', native: 'Hannu ɗaya ba ya wanke baki', english: 'One hand cannot wash a face.', moral: 'Cooperation is necessary.' },
    { kind: 'story', native: 'Kunkuru mai hikima yakan jira', english: 'The wise tortoise knows how to wait.', moral: 'Patience is a strategy.' },
  ],
  Swahili: [
    { kind: 'proverb', native: 'Haraka haraka haina baraka', english: 'Hurry has no blessing.', moral: 'Patience brings a better result.' },
    { kind: 'proverb', native: 'Umoja ni nguvu, utengano ni udhaifu', english: 'Unity is strength, division is weakness.', moral: 'Unity protects the community.' },
    { kind: 'proverb', native: 'Elimu ni mwanga wa maisha', english: 'Education is the light of life.', moral: 'Learning guides the future.' },
    { kind: 'proverb', native: 'Mti hauwezi kuzuia upepo', english: 'A tree cannot stop the wind.', moral: 'Flexibility is wisdom.' },
    { kind: 'alo', native: 'Hadithi huanza usiku', english: 'Folktales begin at night.', moral: 'Stories teach by night.' },
    { kind: 'alo', native: 'Kitendawili: Huenda bila miguu? Upepo', english: 'Riddle: It goes without legs? The wind.', moral: 'Riddles train careful listening.' },
    { kind: 'proverb', native: 'Mto unaosahau chanzo chake hukauka', english: 'A river that forgets its source dries up.', moral: 'Remember your roots.' },
    { kind: 'poem', native: 'Shairi la sifa kwa kizazi cha leo', english: 'A praise poem for today’s generation.', moral: 'Poetry carries identity forward.' },
  ],
};

const READING_LABELS = {
  proverb: 'Proverb study',
  alo: 'Alo storytelling',
  story: 'Story comprehension',
  poem: 'Poetry & praise',
  song: 'Song & memory',
};

const TEXT_FORMS = [
  { id: 'vocabulary', label: 'Vocabulary construction' },
  { id: 'grammar', label: 'Grammar pattern' },
  { id: 'proverb', label: 'Proverb study' },
  { id: 'alo', label: 'Alo storytelling' },
  { id: 'reading', label: 'Reading comprehension' },
  { id: 'poetry', label: 'Poetry & praise' },
];

const safeIndex = (value) => Math.max(0, Math.floor(Number(value) || 0));

const languageKey = (lang) => (LANGUAGES.includes(lang) ? lang : 'Yorùbá');

const normalizeText = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

function hashSeed(stageIndex, salt = 0) {
  return (stageIndex + 1) * 9301 + salt * 49297;
}

function shuffled(list, seed) {
  const out = list.slice();
  let s = (seed + 1) * 9301 + 49297;
  for (let i = out.length - 1; i > 0; i -= 1) {
    s = (s * 9301 + 49297) % 233280;
    const j = Math.floor((s / 233280) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function themeFor(stageIndex) {
  return THEMES[stageIndex % THEMES.length];
}

function grammarFor(stageIndex, cycle) {
  return GRAMMAR_FOCUSES[(stageIndex + cycle * 3) % GRAMMAR_FOCUSES.length];
}

function formFor(stageIndex, cycle) {
  return TEXT_FORMS[(stageIndex + cycle * 2) % TEXT_FORMS.length];
}

export function stageMeta(stageIndex) {
  const index = safeIndex(stageIndex);
  const cycle = Math.floor(index / THEMES.length);
  const theme = themeFor(index);
  const grammar = grammarFor(index, cycle);
  const form = formFor(index, cycle);
  const level = cycle + 1;
  const levelSuffix = cycle ? ` · Level ${level}` : '';
  return {
    index,
    cycle,
    level,
    theme,
    grammar,
    form,
    icon: theme.icon,
    title: `${theme.title} · ${grammar.label}${levelSuffix}`,
    shortTitle: theme.title,
  };
}

export function stageName(stageIndex) {
  return stageMeta(stageIndex).title;
}

function readingFor(lang, meta) {
  const bank = READING_BANK[lang] || READING_BANK['Yorùbá'];
  const preferredKind = meta.form.id === 'alo' ? 'alo' : meta.form.id === 'proverb' ? 'proverb' : meta.form.id === 'poetry' ? 'poem' : '';
  const preferred = preferredKind ? bank.filter((entry) => entry.kind === preferredKind) : [];
  const pool = preferred.length ? preferred : bank;
  return pool[(meta.index + meta.cycle) % pool.length];
}

export function stageContent(lang, stageIndex) {
  const language = languageKey(lang);
  const meta = stageMeta(stageIndex);
  const words = meta.theme.words[language] || meta.theme.words['Yorùbá'];
  const anchor = words[(meta.index + meta.cycle) % words.length];
  const grammarExample = meta.grammar.examples[language] || meta.grammar.examples['Yorùbá'];
  const reading = readingFor(language, meta);
  return {
    ...meta,
    lang: language,
    anchor: { native: anchor[0], english: anchor[1], emoji: anchor[2] },
    grammarExample: { native: grammarExample[0], english: grammarExample[1], tip: grammarExample[2] },
    reading: { ...reading, label: READING_LABELS[reading.kind] || 'Reading comprehension' },
    toneGuide: getPronunciationGuide(anchor[0], language),
  };
}

export function stageSignature(lang, stageIndex) {
  const content = stageContent(lang, stageIndex);
  return [
    content.title,
    content.anchor.native,
    content.grammarExample.native,
    content.reading.native,
    content.form.id,
  ].join('|');
}

function splitWords(text) {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .map((word) => word.replace(/^[“"]+|[”"]+$/g, ''))
    .filter(Boolean);
}

function languageWords(lang) {
  return THEMES.flatMap((theme) => (theme.words[lang] || []).map((entry) => entry[1]));
}

function vocabularyExercise(lang, content) {
  const targetTokens = splitWords(content.anchor.english);
  const allWords = languageWords(lang).filter((word) => !targetTokens.some((token) => normalizeText(token) === normalizeText(word)));
  const distractors = shuffled(allWords, hashSeed(content.index, 3)).slice(0, targetTokens.length === 1 ? 4 : 3);
  const bank = shuffled([
    ...targetTokens.map((text, index) => ({ id: `t-${index}`, text })),
    ...distractors.map((text, index) => ({ id: `d-${index}`, text })),
  ], hashSeed(content.index, 7));
  return {
    type: 'wordbank',
    promptTitle: `Vocabulary construction · ${content.theme.title}`,
    native: content.anchor.native,
    english: content.anchor.english,
    emoji: content.anchor.emoji,
    targetTokens,
    bank,
    stageTitle: content.title,
    toneGuide: content.toneGuide,
  };
}

function pronunciationExercise(lang, content) {
  return {
    type: 'flashcard',
    promptTitle: `Pronunciation · ${content.theme.title}`,
    native: content.anchor.native,
    english: content.anchor.english,
    emoji: content.anchor.emoji,
    toneGuide: content.toneGuide,
    stageTitle: content.title,
  };
}

function grammarExercise(content) {
  const correct = content.grammar.label;
  const options = shuffled([
    { text: correct, correct: true },
    ...shuffled(GRAMMAR_FOCUSES.filter((focus) => focus.label !== correct), hashSeed(content.index, 11))
      .slice(0, 3)
      .map((focus) => ({ text: focus.label, correct: false })),
  ], hashSeed(content.index, 13));
  return {
    type: 'mcq',
    promptTitle: `Grammar · ${content.grammar.label}`,
    native: content.grammarExample.native,
    english: `${content.grammarExample.english} · ${content.grammar.label}`,
    emoji: content.grammar.icon,
    options,
    explanation: content.grammarExample.tip,
    stageTitle: content.title,
  };
}

function readingExercise(content) {
  const reading = content.reading;
  const bank = READING_BANK[content.lang] || READING_BANK['Yorùbá'];
  const wrong = shuffled(bank.filter((entry) => entry.moral !== reading.moral), hashSeed(content.index, 17))
    .slice(0, 3)
    .map((entry) => ({ text: entry.moral, correct: false }));
  const options = shuffled([
    { text: reading.moral, correct: true },
    ...wrong,
  ], hashSeed(content.index, 19));
  return {
    type: 'mcq',
    promptTitle: `Reading · ${reading.label}`,
    native: reading.native,
    english: reading.english,
    emoji: reading.kind === 'alo' ? '🌙' : reading.kind === 'poem' ? '🪶' : '📜',
    options,
    explanation: reading.moral,
    stageTitle: content.title,
  };
}

export function buildStageExercises(lang, stageIndex) {
  const content = stageContent(lang, stageIndex);
  return [
    vocabularyExercise(content.lang, content),
    pronunciationExercise(content.lang, content),
    grammarExercise(content),
    readingExercise(content),
  ];
}

const UNIT_ART_BASES = [
  { id: 1, vignetteLabel: 'Warm hello', vignetteSide: 'right' },
  { id: 2, vignetteLabel: 'Home words', vignetteSide: 'left' },
  { id: 3, vignetteLabel: 'Keep talking', vignetteSide: 'right' },
  { id: 4, vignetteLabel: 'Final stretch', vignetteSide: 'left' },
];

export function buildUnits(stageCount) {
  const total = Math.max(20, Math.ceil(stageCount / 5) * 5);
  const units = [];
  for (let n = 0; n * 5 < total; n += 1) {
    const start = n * 5;
    const end = start + 5;
    const first = stageMeta(start);
    const middle = stageMeta(start + 2);
    const last = stageMeta(end - 1);
    const base = UNIT_ART_BASES[n % UNIT_ART_BASES.length];
    units.push({
      id: n + 1,
      baseId: (n % UNIT_ART_BASES.length) + 1,
      kicker: `Unit ${n + 1}`,
      title: `${first.shortTitle === middle.shortTitle ? first.shortTitle : `${first.shortTitle} · ${middle.shortTitle}`}${first.level > 1 ? ` · Level ${first.level}` : ''}`,
      desc: `Stages ${start + 1}–${end} · ${first.grammar.label}, ${middle.form.label.toLowerCase()} and ${last.grammar.label.toLowerCase()}.`,
      start,
      end,
      vignetteLabel: first.shortTitle,
      vignetteSide: n % 2 === 0 ? base.vignetteSide : (base.vignetteSide === 'right' ? 'left' : 'right'),
      vignetteAt: start + (first.index % 5),
    });
  }
  return units;
}

export function stageCountFor(activeIndex) {
  return Math.max(20, Math.ceil((safeIndex(activeIndex) + 6) / 5) * 5);
}

export const SYLLABUS = Object.freeze({
  themes: THEMES,
  grammarFocuses: GRAMMAR_FOCUSES,
  readingBank: READING_BANK,
  textForms: TEXT_FORMS,
});
