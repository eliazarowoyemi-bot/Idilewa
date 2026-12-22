import { faqCategories as categories, faqEntries as entries } from './faqKnowledge.js';

const ui = {
  en: {
    title: 'How Can We Help You?',
    intro: 'Answers About Learning, Creating, And Growing With Ìdíléwa.',
    heading: 'Frequently Asked Questions',
    caption: 'Find The Answer You Need, Without The Fuss.',
    search: 'Search Questions…',
    help: 'Still Need A Little Help?',
    helpText: 'Our Team Can Help You Find Your Way.',
    contact: 'Contact Support',
    empty: 'No Matching Questions. Try A Different Search.',
    fallback: '',
    categories,
  },
  yo: {
    title: 'Báwo la ṣe lè ràn ọ́ lọ́wọ́?',
    intro: 'Ìrànlọ́wọ́ fún ẹ̀kọ́, àṣà àti ìmọ̀ ẹ̀rọ ní Ìdíléwa.',
    heading: 'Àwọn ìbéèrè tí a sábà máa ń béèrè',
    caption: 'Wá ìdáhùn sí àwọn ìbéèrè rẹ.',
    search: 'Wá ìbéèrè…',
    help: 'Ṣé o nílò ìrànlọ́wọ́ sí i?',
    helpText: 'Kàn sí ẹgbẹ́ ìrànlọ́wọ́ wa.',
    contact: 'Kàn sí wa',
    empty: 'A kò rí ìbéèrè tó bá ìwádìí rẹ mu.',
    fallback: 'Ìdáhùn Gẹ̀ẹ́sì ni a ń fi hàn; a ṣì ń ṣàyẹ̀wò ìtumọ̀ rẹ.',
    categories: ['Gbogbo', 'Ìbẹ̀rẹ̀', 'Ilé Ẹ̀kọ́ Èdè', 'Kóòdù àti Ìṣẹ̀dá', 'Àṣà àti Ìtàn', 'Olùkọ́', 'Òbí àti Ààbò', 'Ètò àti Ìrànlọ́wọ́'],
  },
  ig: {
    title: 'Kedu ka anyị ga-esi nyere gị aka?',
    intro: 'Nweta enyemaka maka mmụta na ihe omume Ìdíléwa.',
    heading: 'Ajụjụ a na-ajụkarị',
    caption: 'Chọta azịza ndị ị chọrọ.',
    search: 'Chọọ ajụjụ…',
    help: 'Ị chọrọ enyemaka ọzọ?',
    helpText: 'Kpọtụrụ ndị ọrụ enyemaka anyị.',
    contact: 'Kpọtụrụ anyị',
    empty: 'Enweghị ajụjụ dabara na ọchụchọ gị.',
    fallback: 'A na-egosi azịza Bekee ka a na-enyocha ntụgharị asụsụ.',
    categories: ['Niile', 'Ịmalite', 'Ụlọ Akwụkwọ Asụsụ', 'Koodu Na Ihe Okike', 'Omenala', 'Ndị Nkuzi', 'Nne Na Nna Na Nchekwa', 'Atụmatụ na Enyemaka'],
  },
  ha: {
    title: 'Ta Yaya Za Mu Taimaka?',
    intro: 'Nemo Taimako Game Da Koyon Harsuna Da Ayyukan Ìdíléwa.',
    heading: 'Tambayoyin Da Ake Yawan Yi',
    caption: 'Nemo Amsoshin Tambayoyinku.',
    search: 'Nemo Tambaya…',
    help: 'Kana buƙatar ƙarin taimako?',
    helpText: 'Tuntuɓi ƙungiyar tallafinmu.',
    contact: 'Tuntuɓe mu',
    empty: 'Ba A Sami Tambayar Da Ta Dace Ba.',
    fallback: 'Ana Nuna Amsar Turanci Yayin Da Ake Duba Fassarar.',
    categories: ['Duka', 'Farawa', 'Makarantar Harsuna', 'Lamba da Ƙirƙira', 'Al’adu', 'Malamai', 'Iyaye Da Tsaro', 'Tsare-Tsare Da Taimako'],
  },
  sw: {
    title: 'Tunawezaje Kukusaidia?',
    intro: 'Pata Msaada Kuhusu Kujifunza Na Shughuli Za Ìdíléwa.',
    heading: 'Maswali Yanayoulizwa Mara Kwa Mara',
    caption: 'Pata Majibu Unayohitaji Kwa Urahisi.',
    search: 'Tafuta Swali…',
    help: 'Unahitaji Msaada Zaidi?',
    helpText: 'Wasiliana Na Timu Yetu Ya Usaidizi.',
    contact: 'Wasiliana Nasi',
    empty: 'Hakuna Maswali Yanayolingana Na Utafutaji Wako.',
    fallback: 'Jibu La Kiingereza Linaonyeshwa Wakati Tafsiri Inapokaguliwa.',
    categories: ['Yote', 'Kuanza', 'Chuo Cha Lugha', 'Programu Na Ubunifu', 'Urithi', 'Wakufunzi', 'Wazazi Na Usalama', 'Mipango Na Usaidizi'],
  },
};

const elements = {
  title: document.getElementById('faqTitle'),
  intro: document.getElementById('faqIntro'),
  heading: document.getElementById('faqHeading'),
  caption: document.getElementById('faqCaption'),
  search: document.getElementById('faqSearch'),
  categories: document.getElementById('faqCategories'),
  questions: document.getElementById('faqQuestions'),
  supportTitle: document.getElementById('faqSupportTitle'),
  supportText: document.getElementById('faqSupportText'),
  supportLink: document.getElementById('faqSupportLink'),
  language: document.getElementById('faqLanguage'),
};

let selectedCategory = 0;
let searchTerm = '';
const expandedQuestions = new Set();

function render() {
  const language = elements.language.value;
  const copy = ui[language] || ui.en;
  document.documentElement.lang = language;
  elements.title.textContent = copy.title;
  elements.intro.textContent = copy.intro;
  elements.heading.textContent = copy.heading;
  elements.caption.textContent = copy.caption;
  elements.search.placeholder = copy.search;
  elements.search.setAttribute('aria-label', copy.search);
  elements.supportTitle.textContent = copy.help;
  elements.supportText.textContent = copy.helpText;
  elements.supportLink.textContent = copy.contact;
  elements.categories.replaceChildren();

  copy.categories.forEach((label, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'faq-category';
    button.textContent = label;
    button.setAttribute('aria-pressed', String(selectedCategory === index));
    button.addEventListener('click', () => {
      selectedCategory = index;
      render();
    });
    elements.categories.append(button);
  });

  elements.questions.replaceChildren();
  const normalizedSearch = searchTerm.toLocaleLowerCase();
  const matches = entries.filter(([question, answer, category]) => {
    const categoryName = `${categories[category]} ${copy.categories[category]}`;
    return (selectedCategory === 0 || category === selectedCategory)
      && (!normalizedSearch || `${question} ${answer} ${categoryName}`.toLocaleLowerCase().includes(normalizedSearch));
  });

  if (!matches.length) {
    const empty = document.createElement('p');
    empty.className = 'faq-empty';
    empty.textContent = copy.empty;
    elements.questions.append(empty);
    return;
  }

  matches.forEach(([question, answer]) => {
    const article = document.createElement('article');
    article.className = 'faq-item';
    const id = `faq-answer-${entries.findIndex((entry) => entry[0] === question)}`;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'faq-question';
    button.setAttribute('aria-expanded', String(expandedQuestions.has(id)));
    button.setAttribute('aria-controls', id);
    const label = document.createElement('span');
    label.textContent = question;
    const plus = document.createElement('span');
    plus.className = 'faq-plus';
    plus.setAttribute('aria-hidden', 'true');
    plus.textContent = expandedQuestions.has(id) ? '−' : '+';
    button.append(label, plus);

    const answerPanel = document.createElement('div');
    answerPanel.id = id;
    answerPanel.className = 'faq-answer';
    answerPanel.hidden = !expandedQuestions.has(id);
    const paragraph = document.createElement('p');
    paragraph.textContent = answer;
    answerPanel.append(paragraph);
    if (language !== 'en') {
      const fallback = document.createElement('p');
      fallback.className = 'faq-fallback';
      fallback.textContent = copy.fallback;
      answerPanel.append(fallback);
    }

    button.addEventListener('click', () => {
      if (expandedQuestions.has(id)) expandedQuestions.delete(id);
      else expandedQuestions.add(id);
      button.setAttribute('aria-expanded', String(expandedQuestions.has(id)));
      answerPanel.hidden = !expandedQuestions.has(id);
      plus.textContent = expandedQuestions.has(id) ? '−' : '+';
    });
    article.append(button, answerPanel);
    elements.questions.append(article);
  });
}

elements.search.addEventListener('input', () => {
  searchTerm = elements.search.value.trim();
  render();
});
elements.language.addEventListener('change', render);
document.getElementById('faqYear').textContent = String(new Date().getFullYear());
render();
