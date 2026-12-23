import type { Outline } from './build';

export interface Template { id: string; name: string; group: 'Work' | 'Teaching' | 'Tech' | 'Personal'; about: string; theme: string; slides: Outline[] }
export const TEMPLATES: Template[] = [
  { id: 'pitch', name: 'Startup pitch', group: 'Work', about: 'Problem, product, numbers and the ask', theme: 'orbit', slides: [
    { layout: 'title', title: 'Your company name', sub: 'One line that says what you do', notes: 'Say who you are and what you do in one breath.' },
    { title: 'The problem', layout: 'content', body: ['Who has this problem, and how often', 'What they do about it today', 'What that costs them in time or money'] },
    { layout: 'number', number: '0 hrs', sub: 'Put your most convincing number here' },
    { title: 'How it works', diagram: { kind: 'process', nodes: ['Connect', 'Automate', 'Review', 'Deliver'] } },
    { title: 'Growth', body: ['Replace these sample figures with yours', 'Say what changed when the line bends'], chart: { kind: 'column', title: 'Sample data', cats: ['Q1', 'Q2', 'Q3', 'Q4'], series: [{ name: 'Customers', vals: [12, 19, 31, 48] }] } },
    { layout: 'compare', title: 'Why us', head: 'Today', head2: 'With us', body: ['Slow, manual steps', 'Tools that do not talk'], body2: ['Done in one place', 'Ready in minutes'] },
    { layout: 'section', title: 'The ask', sub: 'How much, what for, and what it unlocks' } ] },
  { id: 'review', name: 'Quarterly review', group: 'Work', about: 'Results, wins, risks and next steps', theme: 'daylight', slides: [
    { layout: 'title', look: 2, title: 'Quarterly review', sub: 'Team name, quarter' },
    { layout: 'compare', title: 'At a glance', head: 'Went well', head2: 'Needs work', body: ['First win', 'Second win'], body2: ['First gap', 'Second gap'] },
    { title: 'Plan and result', chart: { kind: 'column', title: 'Sample data', cats: ['Month 1', 'Month 2', 'Month 3'], series: [{ name: 'Plan', vals: [40, 45, 50] }, { name: 'Result', vals: [38, 47, 56] }] } },
    { title: 'Numbers', table: [['Measure', 'Last quarter', 'This quarter'], ['Revenue', '', ''], ['Customers', '', ''], ['Support time', '', '']] },
    { title: 'Next quarter', diagram: { kind: 'timeline', nodes: ['Week 2: Plan', 'Week 6: Pilot', 'Week 10: Launch', 'Week 13: Review'] } } ] },
  { id: 'kickoff', name: 'Project kickoff', group: 'Work', about: 'Goal, people, plan and risks', theme: 'coral', slides: [
    { layout: 'title', look: 1, title: 'Project kickoff', sub: 'Project name and date' },
    { title: 'Goal', layout: 'content', body: ['What will be different when we finish', 'How we will know it worked', 'What is not part of this project'] },
    { title: 'Who does what', diagram: { kind: 'org', nodes: ['Project lead', '  Design', '  Engineering', '  Testing'] } },
    { title: 'Plan', diagram: { kind: 'timeline', nodes: ['Discover', 'Design', 'Build', 'Launch'] } },
    { title: 'Risks', diagram: { kind: 'matrix', nodes: ['Likely, big impact', 'Unlikely, big impact', 'Likely, small impact', 'Unlikely, small impact'] } } ] },
  { id: 'lesson', name: 'Class lesson', group: 'Teaching', about: 'Objectives, idea, example and a live question', theme: 'lecture', slides: [
    { layout: 'title', title: 'Lesson title', sub: 'Subject, class' },
    { title: 'By the end you can', layout: 'content', body: ['1. Explain the main idea in your own words', '2. Solve a problem that uses it', '3. Say where it is used in real life'] },
    { layout: 'section', title: 'The main idea', sub: 'One sentence to remember' },
    { layout: 'two', title: 'Worked example', body: ['Given', '  Write what is known', 'Find', '  Write what is asked'], body2: ['1. First step', '2. Second step', '3. Check the answer'] },
    { title: 'Quick check', poll: { q: 'Which one is correct?', opts: ['Answer A', 'Answer B', 'Answer C', 'Not sure yet'] }, notes: 'Go live so students can answer on their phones.' },
    { title: 'Homework', layout: 'content', body: ['Read pages', 'Solve questions', 'Bring one doubt to the next class'] } ] },
  { id: 'research', name: 'Research talk', group: 'Teaching', about: 'Question, method, results and limits', theme: 'journal', slides: [
    { layout: 'title', look: 2, title: 'Title of the study', sub: 'Authors, institute' },
    { title: 'Question', layout: 'content', body: ['What we wanted to know', 'Why the answer matters', 'What earlier work left open'] },
    { title: 'Method', diagram: { kind: 'process', nodes: ['Collect', 'Clean', 'Model', 'Test'] } },
    { title: 'Results', body: ['Say the finding in one sentence', 'These are sample values'], chart: { kind: 'line', title: 'Sample data', cats: ['1', '2', '3', '4', '5'], series: [{ name: 'Baseline', vals: [62, 66, 69, 71, 72] }, { name: 'Ours', vals: [64, 73, 80, 84, 87] }] } },
    { layout: 'compare', title: 'What it means', head: 'We can say', head2: 'We cannot say yet', body: ['First conclusion', 'Second conclusion'], body2: ['First limit', 'Second limit'] },
    { layout: 'section', title: 'Questions?', sub: 'your.name@example.org' } ] },
  { id: 'workshop', name: 'Workshop', group: 'Teaching', about: 'Agenda, polls and group work', theme: 'grape', slides: [
    { layout: 'title', look: 2, title: 'Workshop title', sub: 'Join live from your phone' },
    { title: 'Warm up', poll: { q: 'How much do you know about this already?', opts: ['Nothing yet', 'A little', 'I use it', 'I could teach it'] } },
    { title: 'Today', diagram: { kind: 'timeline', nodes: ['Intro', 'Try it', 'Break', 'Build', 'Share'] } },
    { title: 'Your turn', layout: 'content', body: ['1. Make groups of three', '2. Pick one idea', '3. Sketch it in ten minutes', '4. Show it in one minute'] },
    { title: 'Before you go', poll: { q: 'What should we do next time?', opts: ['Go deeper', 'More practice', 'Something new'] } } ] },
  { id: 'system', name: 'System design', group: 'Tech', about: 'Goals, parts, flow and trade-offs', theme: 'terminal', slides: [
    { layout: 'title', look: 1, title: 'System design', sub: 'Service name, version' },
    { layout: 'two', title: 'Goals', body: ['What it must do', 'How fast', 'How many users'], body2: ['What it will not do', 'What we can add later'] },
    { title: 'Parts', diagram: { kind: 'org', nodes: ['API', '  Accounts', '  Core', '  Storage'] } },
    { title: 'Request flow', diagram: { kind: 'process', nodes: ['Client', 'Edge', 'Service', 'Database'] } },
    { layout: 'compare', title: 'Trade-off', head: 'Option A', head2: 'Option B', body: ['Simple to run', 'Harder to grow'], body2: ['Grows well', 'More moving parts'] } ] },
  { id: 'portfolio', name: 'Portfolio', group: 'Personal', about: 'Show your work with big pictures', theme: 'radiance', slides: [
    { layout: 'title', look: 1, title: 'Your name', sub: 'What you make' },
    { layout: 'picture', title: 'Project one', body: ['What it is', 'What you did'] },
    { layout: 'picture-left', title: 'Project two', body: ['What it is', 'What you did'] },
    { layout: 'quote', quote: 'A kind sentence from somebody you worked with', by: 'Name, company' },
    { layout: 'section', title: 'Say hello', sub: 'you@example.com' } ] },
];
