import { searchSupportKnowledge } from './supportAssistantSearch.js';
import { supportPageKnowledge } from './supportAssistantKnowledge.js';

function normalize(value) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function getSources(urls) {
  return urls
    .map((url) => supportPageKnowledge.find((page) => page.url === url))
    .filter(Boolean)
    .map(({ title, label, url }) => ({ title, label, url }));
}

function createReply(reply, urls) {
  return { reply, sources: getSources(urls) };
}

export function getLocalSupportAssistantReply(question) {
  const normalized = normalize(question);
  if (!normalized) return null;

  if (/^(hi|hello|hey|hiya|good morning|good afternoon|good evening)$/.test(normalized)) {
    return createReply(
      'Hello! I Can Help You Explore Idilewa. Ask Me About Language Learning, Family Accounts, Code, Creative Studio, Voice Lessons, Or Privacy.',
      ['/', '/faq'],
    );
  }

  if (/\b(language|languages|yoruba|igbo|hausa|kiswahili|swahili|pidgin)\b/.test(normalized)) {
    return createReply(
      [
        'Languages You Can Explore',
        'The Language Academy Currently Highlights Yorùbá, Igbo, Hausa, And Kiswahili. Its Beginner-Friendly Activities Include Lessons, Listening, And Pronunciation Practice.',
        'Nigerian Pidgin Is Available In AI Conversation And Selected Plotweaver Voice Tools. Availability Varies By Service.',
        'A Good Next Step: Choose A Language In The Academy, Then Try Voice Lessons To Practise Listening And Speaking.',
      ].join('\n\n'),
      ['/?view=academy', '/voice_lessons', '/ai-conversation'],
    );
  }

  if (/\b(family|families|parent|parents|guardian|guardians|child|children)\b/.test(normalized)
    && /\b(start|started|begin|account|sign up|signup|join|safe|safety)\b/.test(normalized)) {
    return createReply(
      [
        'Getting Started As A Family',
        '1. Explore The Academy And Choose A Language Or Activity Together. You Can Browse Before Creating An Account.',
        '2. When You Want To Save Supported Progress, An Adult Can Create A Family Account In The Parent Portal.',
        '3. A Child Account Needs Parent Or Guardian Approval By Email Before The Learner Can Sign In. Tutor Connections Need Separate Approval.',
        'For Privacy, Avoid Entering A Child’s Full Legal Name, School, Address, Phone Number, Or Other Sensitive Details.',
      ].join('\n\n'),
      ['/', '/parents', '/parents.html#/privacy'],
    );
  }

  if (/\b(code|coding|programming|creative|creativity|studio|drawing|animation|3d)\b/.test(normalized)) {
    return createReply(
      [
        'Code And Creative Studio',
        'Code Playground: Try Beginner-Friendly Coding, Computational-Thinking Activities, Language-Connected Lessons, And Games. Code Execution Depends On The Configured Runner Service.',
        'Creative Studio: Explore Drawing, Toon Creation, 3D Scenes, Animation, And Storytelling. Saving And Returning To A Project Can Depend On The Device And Browser.',
        'They Are Separate Experiences, So You Can Create Art In Creative Studio And Switch To Code When You Want To Build Or Experiment With Programming.',
      ].join('\n\n'),
      ['/code', '/creative-studio'],
    );
  }

  const matches = searchSupportKnowledge(question, 3);
  if (!matches.length) return null;

  return {
    reply: [
      'Here’s What I Found In The Idilewa Help Guide:',
      ...matches.map(({ title, content }) => `${title}\n${content}`),
    ].join('\n\n'),
    sources: matches.map(({ title, label, url }) => ({ title, label, url })),
  };
}
