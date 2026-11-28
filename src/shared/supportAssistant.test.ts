import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialSupportMessages,
  generateSupportReply,
  SUPPORT_QUICK_PROMPTS,
} from './supportAssistant.ts';

test('generateSupportReply matches booking flow questions accurately', () => {
  const reply = generateSupportReply('How do I book a vehicle and check booking status?');
  assert.equal(reply.category, 'booking');
  assert.match(reply.answer, /Pending|Confirmed|Picked Up|Completed/i);
  assert.ok(reply.links.some((l) => l.to === '/vehicles'));
});

test('generateSupportReply matches cancellation policy questions accurately', () => {
  const reply = generateSupportReply('Can I cancel my booking for free and get a refund?');
  assert.equal(reply.category, 'policies');
  assert.match(reply.title, /Cancellation/i);
  assert.match(reply.answer, /free of charge/i);
  assert.ok(reply.links.some((l) => l.to === '/dashboard'));
});

test('generateSupportReply matches security deposit and FairFare GST pricing questions', () => {
  const reply = generateSupportReply('Are security deposits refundable and is 18% GST included?');
  assert.equal(reply.category, 'policies');
  assert.match(reply.answer, /18% GST/i);
  assert.ok(reply.highlights.some((h) => /100% refundable/i.test(h)));
});

test('generateSupportReply matches late return grace window and extensions', () => {
  const reply = generateSupportReply('What happens if my return is delayed or late?');
  assert.equal(reply.category, 'policies');
  assert.match(reply.answer, /1-hour/i);
  assert.ok(reply.highlights.some((h) => /15%/i.test(h)));
});

test('generateSupportReply matches KYC document requirements', () => {
  const reply = generateSupportReply('Which documents do I need for KYC and Aadhaar verification?');
  assert.equal(reply.category, 'kyc');
  assert.match(reply.answer, /Aadhaar Card and Indian Driving Licence/i);
  assert.ok(reply.links.some((l) => l.to === '/profile#kyc'));
});

test('generateSupportReply matches vehicle features, EVs, and SmartFit AI', () => {
  const reply = generateSupportReply('Tell me about EV charging range and vehicle safety features');
  assert.equal(reply.category, 'vehicles');
  assert.ok(reply.highlights.some((h) => /80–100%/i.test(h)));
  assert.ok(reply.links.some((l) => l.to === '/find-my-ride'));
});

test('generateSupportReply matches pickup hub and roadside assistance queries', () => {
  const reply = generateSupportReply('What are the pickup hub timings and emergency breakdown support?');
  assert.equal(reply.category, 'hubs');
  assert.match(reply.answer, /06:00 AM/i);
  assert.ok(reply.links.some((l) => l.to === '/#contact'));
});

test('generateSupportReply provides graceful greeting and fallback responses', () => {
  const greeting = generateSupportReply('Hello!');
  assert.equal(greeting.category, 'general');
  assert.match(greeting.title, /Welcome/i);

  const fallback = generateSupportReply('xyzzy unknown topic question');
  assert.equal(fallback.category, 'general');
  assert.ok(fallback.links.some((l) => l.to === '/#contact'));
  assert.ok(fallback.followUpPrompts.length > 0);
});

test('createInitialSupportMessages returns welcome message and SUPPORT_QUICK_PROMPTS resolve to dedicated topics', () => {
  const initial = createInitialSupportMessages('2026-11-25T10:00:00.000Z');
  assert.equal(initial.length, 1);
  assert.equal(initial[0].sender, 'assistant');
  assert.ok(SUPPORT_QUICK_PROMPTS.length >= 4);

  for (const prompt of SUPPORT_QUICK_PROMPTS) {
    const reply = generateSupportReply(prompt.query);
    assert.equal(reply.category, prompt.category);
    assert.ok(reply.highlights.length > 0);
  }
});
