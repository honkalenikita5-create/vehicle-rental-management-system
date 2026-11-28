import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAPS_GROUNDING_MODEL,
  buildMapsGroundingPresets,
  extractMapsGroundingSources,
  parseMarkdownBlocks,
} from './mapsGrounding';

test('MAPS_GROUNDING_MODEL uses gemini-4-hydrogen', () => {
  assert.equal(MAPS_GROUNDING_MODEL, 'gemini-4-hydrogen');
});

test('extractMapsGroundingSources deduplicates places, preserves review snippets, and filters unsafe URLs', () => {
  const result = extractMapsGroundingSources([
    {
      maps: {
        uri: 'https://maps.google.com/?cid=101',
        title: 'Tata Power EZ Charge - Indiranagar',
        placeId: 'places/ChIJ123',
        placeAnswerSources: {
          reviewSnippets: [
            {
              title: 'Fast 60kW CCS2 charger',
              googleMapsUri: 'https://maps.google.com/maps/reviews/1',
              authorAttribution: { displayName: 'Arjun M.' },
              relativePublishTimeDescription: '2 weeks ago',
            },
          ],
        },
      },
    },
    {
      // Duplicate place URI with additional review snippet
      maps: {
        uri: 'https://maps.google.com/?cid=101',
        title: 'Tata Power EZ Charge - Indiranagar',
        placeAnswerSources: {
          reviewSnippets: [
            {
              title: 'Easy parking access',
              googleMapsUri: 'https://maps.google.com/maps/reviews/2',
            },
          ],
        },
      },
    },
    {
      // Unsafe URI must be skipped
      maps: {
        uri: 'javascript:alert(1)',
        title: 'Malicious link',
      },
    },
  ]);

  assert.equal(result.length, 1);
  assert.equal(result[0].title, 'Tata Power EZ Charge - Indiranagar');
  assert.equal(result[0].placeId, 'places/ChIJ123');
  assert.equal(result[0].reviews.length, 2);
  assert.equal(result[0].reviews[0].authorName, 'Arjun M.');
  assert.equal(result[0].reviews[1].googleMapsUri, 'https://maps.google.com/maps/reviews/2');
});

test('buildMapsGroundingPresets tailors EV charging vs fuel prompts to hub and fuelType', () => {
  const evPresets = buildMapsGroundingPresets({
    hubName: 'Bengaluru — Indiranagar Hub',
    fuelType: 'Electric',
  });
  assert.equal(evPresets.length, 3);
  assert.equal(evPresets[0].label, 'EV Fast Chargers Nearby');
  assert.ok(evPresets[0].query.includes('Bengaluru — Indiranagar Hub'));

  const petrolPresets = buildMapsGroundingPresets({
    city: 'Mumbai',
    fuelType: 'Petrol',
  });
  assert.equal(petrolPresets[0].label, 'Fuel & EV Stations');
  assert.ok(petrolPresets[0].query.includes('Mumbai'));
});

test('parseMarkdownBlocks structures headings, bullets, and paragraphs safely', () => {
  const blocks = parseMarkdownBlocks(
    '## Nearby Chargers\n- **Tata Power**: Open 24 hours\n1. PlugShare Station\nCall ahead for peak hours.',
  );
  assert.deepEqual(blocks, [
    { type: 'heading', text: 'Nearby Chargers' },
    { type: 'bullet', text: 'Tata Power: Open 24 hours' },
    { type: 'bullet', text: 'PlugShare Station' },
    { type: 'paragraph', text: 'Call ahead for peak hours.' },
  ]);
});
