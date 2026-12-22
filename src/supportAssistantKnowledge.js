import { faqEntries } from './faqKnowledge.js';

export const supportPageKnowledge = Object.freeze([
  {
    title: 'Home And Getting Started',
    label: 'Home',
    url: '/',
    keywords: 'Home Start Account Welcome Platform',
    content: 'Ìdíléwa Brings African Language Learning, Culture, Family Activities, And Technology Learning Together. The Home Page Links To The Language Academy, Voice Lessons, Code, AI Conversation, Heritage, Tutors, And Family Features. Visitors Can Explore Activities And Create An Account When They Want To Save Supported Progress.',
  },
  {
    title: 'Language Academy',
    label: 'Language Academy',
    url: '/?view=academy',
    keywords: 'Language Yorùbá Yoruba Igbo Hausa Kiswahili Swahili Pidgin Lessons Academy',
    content: 'The Language Academy currently highlights Yorùbá, Igbo, Hausa, and Kiswahili. Activities welcome beginners and include lessons, listening, pronunciation practice, and English explanations where available. Nigerian Pidgin is available in AI Conversation and selected Plotweaver voice tools where supported; language availability varies by service.',
  },
  {
    title: 'Languages And Courses',
    label: 'Languages And Courses',
    url: '/languages',
    keywords: 'Language Course Levels Modules Lessons Curriculum',
    content: 'Language Discovery introduces the supported learning paths and language tools. The course experience organizes learning into levels, modules, and lessons; the focused lesson page provides prompts, answer validation, and progress rewards. Check the pages for the current activities offered in each language.',
  },
  {
    title: 'Focused Lesson Practice',
    label: 'Lessons',
    url: '/lesson',
    keywords: 'Lesson Practice Prompt Answer Validate Progress Reward',
    content: 'The Focused Lesson Page Presents Learning Prompts, Checks Learner Answers, And Can Award Progress Rewards. Available Lessons Depend On The Selected Language And Course Path.',
  },
  {
    title: 'Structured Language Courses',
    label: 'Courses',
    url: '/course',
    keywords: 'Course Curriculum Modules Levels Lessons Practice',
    content: 'The Courses page organizes language learning into structured levels, modules, and lessons. The available content depends on the selected language and learning path; use the course page to see the current lessons and continue into focused practice.',
  },
  {
    title: 'Voice Lessons And Pronunciation',
    label: 'Voice Lessons',
    url: '/voice_lessons',
    keywords: 'Voice Speaking Pronunciation Listening Speech Audio Trainer',
    content: 'Voice Lessons provides age-adaptive language practice, listening and speaking activities, and pronunciation tools. Browser microphone permissions and device capabilities affect microphone features. Plotweaver provides supported speech and transcription features; language coverage varies by service, so an unavailable feature should not be assumed to work for every language.',
  },
  {
    title: 'Voice African Language Trainer',
    label: 'Trainer',
    url: '/voice_lessons',
    keywords: 'Trainer Voice Audio Soundboard Tone Pronunciation Lessons',
    content: 'The older Trainer address redirects to the current Voice Lessons experience. Voice Lessons offers age-adaptive learning paths, listening and speaking activities, and supported speech tools. Available languages and features vary by activity and provider support; microphone tools require browser permission and a compatible device.',
  },
  {
    title: 'Speech And Language Tools',
    label: 'Voice Tools',
    url: '/voices',
    keywords: 'Voice Translate Translation Text To Speech Transcription Speech To Text Cloning Plotweaver Pidgin Nigerian',
    content: 'Ìdíléwa offers supported voice and translation tools through Plotweaver, including speech generation, transcription, translation, and an opt-in voice-cloning flow. Nigerian Pidgin is available in selected Plotweaver voice tools where supported. Availability differs by language and operation. Voice cloning requires explicit permission for the recording; never upload a child’s or another person’s voice without informed permission. Generated audio and recordings are not stored by Idilewa.',
  },
  {
    title: 'AI Conversation',
    label: 'AI Conversation',
    url: '/ai-conversation',
    keywords: 'AI Chat Gemini Ollama Conversation Practice Language Coach Messages Saved',
    content: 'AI Conversation is a language practice experience for Yorùbá, Igbo, Hausa, Kiswahili, and Nigerian Pidgin. The server-side provider selected for the deployment (Gemini or local Ollama Desktop) generates replies; Plotweaver handles supported speech and reply translation. Authenticated conversation history can be saved to the account, while anonymous chats are not saved by Idilewa. Users should not enter personal or identifying information.',
  },
  {
    title: 'Code Playground And Development Center',
    label: 'Code Playground',
    url: '/code',
    keywords: 'Code Coding STEM Programming Scratch Games Development Center',
    content: 'The Code Playground and Development Center provide beginner-friendly coding, computational-thinking activities, language-aware coding lessons, and games. Some activities offer difficulty choices. Code execution depends on the configured runner service; the page reports execution failures rather than treating them as successful runs.',
  },
  {
    title: 'Kids Arcade',
    label: 'Kids Arcade',
    url: '/?view=codeLab#all-coding-games',
    keywords: 'Kids Arcade Games Turbo Racers Balloon Ludo Score Progress',
    content: 'Turbo Racers and Balloon Ludo are available in the Code Playground All games catalogue. Completed results can update learner progress; guests use browser-local progress and signed-in learners use supported account sync. Saved game results contain score, outcome, language, and difficulty, not player names.',
  },
  {
    title: 'Creative Studio',
    label: 'Creative Studio',
    url: '/creative-studio',
    keywords: 'Creative Studio Drawing Art Stories Animation Toon 3D Projects',
    content: 'Creative Studio Lets Learners Explore Drawing, Toon Creation, 3D Scenes, Animation, And Storytelling. Project-Saving And Return-To-Project Behavior Can Depend On The Device And Browser. Creative Studio Is Not The Same As The Code Playground, Which Remains Available Separately.',
  },
  {
    title: 'Heritage Library',
    label: 'Heritage Library',
    url: '/heritage-library',
    keywords: 'Heritage Culture Stories Traditions Riddles Oral History',
    content: 'The Heritage Library brings together cultural stories, Oríkì, Òwe, traditions, riddles, and related learning resources. Cultural material should be understood with its speaker, source, and community context; the site treats culture as living knowledge rather than decoration.',
  },
  {
    title: 'Oral Traditions',
    label: 'Oral Traditions',
    url: '/oral',
    keywords: 'Oral Tradition Poetry Proverb Song Spoken Word Genre',
    content: 'The Oral Traditions Pages Introduce Oríkì, Òwe, Spoken Word, Song, And Related Cultural Genres. Learning Materials Emphasize Attribution, Speaker Context, Permission, And Respect For The Communities That Carry These Traditions.',
  },
  {
    title: 'Òwe And Proverb Activities',
    label: 'Òwe',
    url: '/owe',
    keywords: 'Owe Proverb Meaning Translation Story Reflection Contribute',
    content: 'Òwe pages support learning about proverbs through original text, translations, stories, and reflection. A proverb contribution submitted while signed in is private to that account and is not published automatically; guest contributions stay on the current device. Personal reflections remain on the device. One proverb page discusses “Sùúrù ni baba ìwà” as one common rendering, not as the only possible wording.',
  },
  {
    title: 'Òwe Detail And Meaning',
    label: 'Òwe Meaning',
    url: '/owe_detail',
    keywords: 'Owe Detail Sùúrù Ni Baba Ìwà Proverb Meaning Translation Variation',
    content: 'The Òwe Detail Page Explores “Sùúrù Ni Baba Ìwà” And Gives “Patience Is The Father Of Good Character” As One Common Classroom Rendering. Speakers May Render The Final Word Differently, So Meaning Depends On Voice And Context.',
  },
  {
    title: 'Oríkì',
    label: 'Oríkì',
    url: '/oriki',
    keywords: 'Oriki Yoruba Praise Poetry Remembrance Attribution',
    content: 'The Oríkì page explores Yorùbá praise poetry and remembrance, including rhythm, speaker, attribution, and permission. Cultural interpretations can vary; the page should not be treated as a substitute for community knowledge or a fluent speaker.',
  },
  {
    title: 'Culture Keepers',
    label: 'Culture Keepers',
    url: '/keepers',
    keywords: 'Culture Keepers Attribution Privacy Community Agency',
    content: 'Culture Keepers Foregrounds Attribution, Privacy, And Community Agency In Sharing Cultural Knowledge. Cultural Information Should Be Credited Appropriately And Shared With Permission Where Required.',
  },
  {
    title: 'Family Portal And Parent Safety',
    label: 'For Families',
    url: '/parents',
    keywords: 'Family Parent Guardian Child Account Consent Privacy Dashboard',
    content: 'The Family Portal Supports Parent Sign-Up And Sign-In, Guardian-Approved Family Links, Learner Progress, Connection Updates, And Account Settings. Child Account Access Depends On The Guardian Approval Flow. Parent And Learner Data Is Protected Behind Authenticated, Role-Checked Services. This Workflow Does Not Replace Legal Identity Verification Or Educator Background Checks.',
  },
  {
    title: 'Tutor Marketplace And Verified Tutors',
    label: 'Find A Tutor',
    url: '/tutors',
    keywords: 'Marketplace Tutor Directory Verified Badge Find A Tutor Heritage Language Connect',
    content: 'The Tutor Marketplace Lists Every Tutor Who Has Kept Their Profile In The Directory, And Every Card Opens A Profile. A Verified Tutor Submitted All Six Required Documents And Nothing Was Sent Back, Without Paying Anything. A Badged Tutor Is A Verified Tutor Who Also Paid The One-Off £5 Fee, And Only A Badged Tutor Carries The Blue Tick. Tutors Still Working Through The Documents Are Listed Without Either Label. A Family Approves Every Connection Before Lessons Are Booked, And The Tutor Verification Page Explains Each Step To Tutors.',
  },
  {
    title: 'Family Tasks',
    label: 'Family Tasks',
    url: '/family-tasks',
    keywords: 'Family Task Parent Assign Submit Approval Points Rewards',
    content: 'A linked parent can assign Family Tasks. Learners can submit work, and points are added only after parent approval. Access requires the appropriate authenticated family link; the assistant cannot view or change a family’s private tasks.',
  },
  {
    title: 'Tutor Discovery And Booking',
    label: 'Tutorship',
    url: '/tutor',
    keywords: 'Tutor Teacher Booking Lessons Messaging Availability Rates',
    content: 'Tutor pages show sample educator profiles and discovery experiences. Live online tutor booking and tutor messaging are not currently enabled; displayed profiles are not confirmation of a real appointment or availability. Do not share personal or child contact information through tutor pages.',
  },
  {
    title: 'Educator Portal',
    label: 'Educator Portal',
    url: '/educator-portal',
    keywords: 'Educator Teacher Portal Invitation Guardian Learners Lessons Profile',
    content: 'The Educator Portal Includes Invitation-Based Educator Access And Guardian-Approved Learner Connections, With Educator Tools For Lessons, Messages, Profiles, Availability, And Settings. Access Requires A Valid Invitation And Required Guardian Approval. It Is Not A Public Tutor-Booking System.',
  },
  {
    title: 'Privacy And Family Safety',
    label: 'Privacy',
    url: '/parents.html#/privacy',
    keywords: 'Privacy Data Accounts Children Browser Storage Supabase Review Delete',
    content: 'The Privacy page says supported lesson and game progress syncs for signed-in learners. Proverb contributions submitted while signed in are private to the account and are not published automatically; guest contributions, personal reflections, drafts, preferences, and profile photos stay in the current browser. Common support questions are answered from a local Idilewa help guide; questions that need a generated reply and recent messages are sent to the server-side provider configured for the deployment (Gemini or local Ollama Desktop). Idilewa does not save support chats. Child accounts require guardian email approval, and tutor connections require separate approval. Do not enter sensitive child details. Families can clear browser data or contact Idilewa to request review or deletion of account data.',
  },
  {
    title: 'Contact The Idilewa Team',
    label: 'Contact',
    url: '/parents.html#/contact',
    keywords: 'Contact Support Help Accessibility School Partnership Safety Email',
    content: 'The Contact Page Welcomes Questions About Learning, Schools, Accessibility, And The Platform. It Notes That School And Tutor Listings Are Previews, Teacher Connections Remain Disabled Pending Safeguarding Verification, And The Inbox Is Not An Emergency Service. Use The Contact Page For Its Current Email Address And Do Not Send Passwords, One-Time Codes, Or Sensitive Child Information.',
  },
  {
    title: 'Pricing And Plans',
    label: 'Pricing',
    url: '/pricing',
    keywords: 'Pricing Cost Free Plan Family School Payment Billing Subscription',
    content: 'The current Family and School learning plans are $0 USD per month. No payment details are collected and no subscription is started. There are no paid plans at present. The Pricing page is the source for current plan features and availability.',
  },
  {
    title: 'Profile And Learning Progress',
    label: 'Profile And Progress',
    url: '/profile',
    keywords: 'Profile Progress Points Streak Badges Account Save Sync',
    content: 'Learner progress pages can show points, streaks, badges, and learning activity. Guests keep supported progress in browser-local state; supported signed-in flows can sync progress to the account. Not every activity currently saves to a remote account.',
  },
  {
    title: 'Moral Champions',
    label: 'Moral Champions',
    url: '/milestones',
    keywords: 'Moral Champions Life Adventures Challenge Game Badges Progress',
    content: 'Moral Champions is an interactive life-adventures learning game. Challenge progress is saved on the current device; when a learner is signed in, supported progress can sync to the learner account. The page shows an explicit status if account synchronization fails.',
  },
  {
    title: 'About Ìdíléwa',
    label: 'About Ìdíléwa',
    url: '/about',
    keywords: 'About Mission History African Language Technology Culture',
    content: 'Ìdíléwa Connects African Language Learning, Oral Memory, Cultural Storytelling, Family Learning, And Technology Education. Its Product Approach Treats Culture As Living Knowledge Carried By People Across Generations.',
  },
  {
    title: 'Help Centre And Contact',
    label: 'Help Centre',
    url: '/faq',
    keywords: 'Help FAQ Contact Support Email Technical Problem',
    content: 'The Help Centre Provides Answers About Learning, Family Accounts, Tutors, Safety, And Plans. General Enquiries Can Be Sent To hello@idilewa.com. Technical Support Can Be Reached At support@idilewa.com. Do Not Email Passwords, Access Codes, Or Sensitive Child Information.',
  },
  {
    title: 'Guardian Consent',
    label: 'Consent',
    url: '/consent',
    keywords: 'Consent Parent Guardian Child Code Verification Safety',
    content: 'The Consent Page Demonstrates Guardian Approval And Local Verification-Code Flows. It Does Not Replace Legal Identity Verification, Background Checks, Or A Completed Production Safeguarding Process.',
  },
  {
    title: 'Parent And Learner Sign-In',
    label: 'Sign In',
    url: '/login',
    keywords: 'Login Sign In Signup Password Reset Email Account Authentication',
    content: 'Parent And Learner Authentication Uses The Family Sign-In Screens. Account Confirmation And Password Recovery Follow The Email Instructions On Those Screens. Never Share Passwords Or Verification Codes With Support.',
  },
  {
    title: 'Oral Genre Guide',
    label: 'Oral Genres',
    url: '/oral_genre',
    keywords: 'Genre Oral Context Attribution Speaker Permission',
    content: 'The Oral Genre Guide Links Cultural Forms With Attribution, Speaker Context, And Consent. The Surrounding Pages Provide Educational Introductions, Not Authoritative Rulings On Every Community Tradition.',
  },
  {
    title: 'Owe Story And Reflection',
    label: 'Òwe Story And Reflection',
    url: '/owe_story',
    keywords: 'Owe Story Dami Okra Seed Reflection Classroom',
    content: 'The Òwe classroom story about Dami and the okra seed is an educational example, explicitly not presented as a traditional folktale. Reflection pages invite personal responses; those responses remain on the current device.',
  },
  {
    title: 'Òwe contribution',
    label: 'Contribute An Òwe',
    url: '/owe_add',
    keywords: 'Owe Add Contribution Proverb Consent Attribution Account Private Device Storage',
    content: 'The Òwe contribution form asks learners to provide a meaning or context and confirm they have permission to share the material. Signed-in submissions are private to the account and are not published automatically; guest submissions stay on the current device. Avoid including personal or identifying details.',
  },
  {
    title: 'Òwe reflection',
    label: 'Òwe Reflection',
    url: '/owe_reflection',
    keywords: 'Owe Reflection Child Response Device Privacy Story',
    content: 'The Òwe Reflection Activity Invites A Learner To Choose A Feeling, Share A Thought, And Choose A Helpful Action. Responses Stay On The Current Device And May Be Visible To Others Using That Device.',
  },
  {
    title: 'Student And Teacher Connections',
    label: 'Connections',
    url: '/connect_students',
    keywords: 'Connect Students Teachers Guardian Sample Assignments',
    content: 'Student and teacher connection pages demonstrate sample assignments and learner links. Educator access requires invitation and guardian verification; sample content is not a real booking or an open connection to a tutor.',
  },
  {
    title: 'Connect With Teachers',
    label: 'Connect With Teachers',
    url: '/connect_teachers',
    keywords: 'Teacher Tutor Educator Directory Guardian Consent Sample Profile',
    content: 'Connect with Teachers displays example educator profiles. No teacher connection or request can be made from this preview. Any future child–educator introduction requires guardian approval and the required safeguarding checks; the directory is not a booking service.',
  },
]);

export const supportFaqKnowledge = Object.freeze(faqEntries.map(([title, content, category]) => {
  const searchText = `${title} ${content}`.toLowerCase();
  if (title === 'Which Languages Does The Language Academy Cover?') {
    return { title, content, url: '/?view=academy', label: 'Language Academy', keywords: '' };
  }
  if (category === 2 && /voice|pronunciation|microphone/.test(searchText)) {
    return { title, content, url: '/voice_lessons', label: 'Voice Lessons', keywords: '' };
  }
  if (category === 3 && /creative|draw|stor/.test(searchText)) {
    return { title, content, url: '/creative-studio', label: 'Creative Studio', keywords: '' };
  }
  if (category === 6 && /task/.test(searchText)) {
    return { title, content, url: '/family-tasks', label: 'Family Tasks', keywords: '' };
  }
  if (category === 7 && /plan|price|paid|free|billing/.test(searchText)) {
    return { title, content, url: '/pricing', label: 'Pricing', keywords: '' };
  }
  if (category === 7 && /password|reset/.test(searchText)) {
    return { title, content, url: '/login', label: 'Sign In', keywords: '' };
  }

  const sources = {
    1: ['/about', 'About Ìdíléwa'],
    2: ['/?view=academy', 'Language Academy'],
    3: ['/code', 'Code And Creativity'],
    4: ['/heritage-library', 'Heritage Library'],
    5: ['/tutor', 'Tutorship'],
    6: ['/parents', 'For Families'],
    7: ['/faq', 'Help Centre'],
  };
  const [url, label] = sources[category] || sources[7];
  return { title, content, url, label, keywords: '' };
}));
