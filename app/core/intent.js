// Works out what the student wants from what they type. Code does this for
// anything the tutor must always get right. All else goes to the model as a question.

import { readCommand } from './conductor.js';
import { readMinutes } from './timeplan.js';

const TOOLS = [
  ['flashcards', /\bflash ?cards?\b/], ['mind_map', /\b(mind|concept) ?maps?\b/], ['study_guide', /\b(study guide|summary sheet|cheat ?sheet|review sheet)\b/],
  ['match_pairs', /\b(match(ing)?) (game|pairs|terms)\b/], ['order_steps', /\b(order|sequence) (the )?steps\b|\btimeline\b/],
  ['compare_table', /\bcompar(e|ison)\b.*\b(table|chart|side by side)\b|\b(table|chart)\b.*\bcompar/], ['worked_example', /\b(worked (example|case)|practice case|patient case)\b/],
  ['analogy_card', /\banalog(y|ies)\b/],
];

/** The student wants something from outside their own sources. "Sources of iron" is not that. */
const RESEARCH = /\b(?:another|different|other|outside|new|more|better)\s+(?:re)?(?:source|reference|article|website|site|textbook|book)s?\b(?!\s+(?:of|for)\b)|\b(?:do|try) (?:some |more |a little |your own )*research\b|\bresearch (?:it|this|that|more|how|what|why)\b|\blook (?:it|this|that|them) up\b|\blook (?:online|elsewhere|outside)\b|\b(?:search|check|look on|find it on) (?:the |on |it on )*(?:web|internet|online|wikipedia|google)\b/i;

/** "Explain it with an analogy" is a way of explaining. "Make an analogy card" is a Studio tool. */
const WAY = /\b(?:explain|describe|teach|tell|say|put|show|walk me through|break it down)\b[^?]*\b(?:(?:with|using|through|by|as|in|like|via)\b[^?]*\b(?:analog(?:y|ies)|metaphor|examples?|scenario|story|real life|everyday life|step by step|cause|simple|simpler|plain|contrast)|step by step|simply)\b|\b(?:give|show|use|tell) (?:me )?(?:an?|another|some|a different) (?:analog(?:y|ies)|metaphor|(?:real[- ]life |concrete )?examples?)\b/i;

const LEARN = /^(?:(?:hi|hello|hey|ok|okay|please|so)[,! ]+)*(?:(?:can|could|would) you (?:please )?)?(?:please )?(?:(?:help me (?:to )?(?:learn|study|understand|review))|(?:i(?:'d| would)? (?:want|like|need|have)(?: to)? (?:learn|study|understand|review|know))|(?:teach me)|(?:let'?s (?:learn|study|do|cover))|(?:learn|study|cover))(?: more)?(?: (?:about|on|how|the topic of))? +(.+?)[.!?]*$/i;

const strip = (s) => s
  .replace(/\b(?:in|for|within|i have|i only have|i've got)\s+(?:about\s+|around\s+|only\s+)?(?:\d+(?:\.\d+)?\s*(?:-\s*)?(?:minutes?|mins?|hours?|hrs?)|half an hour|an hour(?: and a half)?)\b/gi, '')
  .replace(/[,.\s]+$/, '').replace(/^\s*(?:about|on)\s+/i, '').replace(/\s{2,}/g, ' ').trim();

/**
 * Returns { kind, ... }:
 *   research, learn (topic, minutes), time (minutes), start, tool (tool), command (name), ask
 */
export function readIntent(text, { empty = false } = {}) {
  const t = text.trim(); const low = t.toLowerCase();
  const minutes = readMinutes(t);
  if (!empty && t.length < 300 && WAY.test(t) && !/\b(card|studio)\b/i.test(t)) return { kind: 'research' };
  const tool = TOOLS.find(([, re]) => re.test(low));
  if (tool && !empty && t.length < 160) return { kind: 'tool', tool: tool[0] };

  if (!empty && t.length < 300 && RESEARCH.test(t)) return { kind: 'research' };

  const learn = t.length < 200 && t.match(LEARN);
  if (learn) {
    const topic = strip(learn[1]);
    // "Study this", "teach me my notes" mean what is already here.
    if (/^(this|it|that|these|everything|all( of it)?|my (notes|material|sources?)|the (notes|material|sources?)|now)?$/i.test(topic)) return { kind: 'start', minutes };
    return { kind: 'learn', topic, minutes };
  }
  if (/^(let'?s (start|go|begin)|start|begin|go|ready|i'?m ready|start (studying|the session|session|learning))[.! ]*$/.test(low)) return { kind: 'start', minutes };
  if (minutes && t.length < 80 && !/\?$/.test(t)) return { kind: 'time', minutes };
  const command = readCommand(t);
  if (command) return { kind: 'command', name: command };
  // In a new notebook, a few words are a topic to learn.
  if (empty && t.length < 160) return { kind: 'learn', topic: strip(t.replace(/^(what (is|are)|how (does|do)|explain|tell me about)\s+/i, '').replace(/\?+$/, '')), minutes };
  return { kind: 'ask' };
}
