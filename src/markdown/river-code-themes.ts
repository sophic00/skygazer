import type { ShikiConfig } from 'astro';

type CodeTheme = Exclude<NonNullable<ShikiConfig['theme']>, string>;

interface Palette {
  readonly text: string;
  readonly background: string;
  readonly comment: string;
  readonly keyword: string;
  readonly string: string;
  readonly number: string;
  readonly function: string;
  readonly type: string;
}

function createTheme(name: string, type: 'light' | 'dark', p: Palette): CodeTheme {
  return {
    name,
    type,
    colors: { 'editor.foreground': p.text, 'editor.background': p.background },
    settings: [
      { settings: { foreground: p.text, background: p.background } },
      {
        scope: ['comment', 'punctuation.definition.comment'],
        settings: { foreground: p.comment, fontStyle: 'italic' },
      },
      {
        scope: ['keyword', 'storage', 'keyword.operator.word', 'variable.language'],
        settings: { foreground: p.keyword },
      },
      { scope: ['keyword.operator', 'punctuation'], settings: { foreground: p.text } },
      { scope: ['string', 'markup.inline.raw'], settings: { foreground: p.string } },
      {
        scope: ['constant.numeric', 'constant.language', 'constant.character', 'constant.other'],
        settings: { foreground: p.number },
      },
      {
        scope: ['entity.name.function', 'support.function', 'meta.function-call.generic'],
        settings: { foreground: p.function },
      },
      {
        scope: [
          'entity.name.type',
          'entity.name.class',
          'support.type',
          'support.class',
          'storage.type.numeric',
          'storage.type.string',
          'storage.type.byte',
          'entity.name.tag',
        ],
        settings: { foreground: p.type },
      },
      { scope: ['markup.inserted'], settings: { foreground: p.string } },
      { scope: ['markup.deleted'], settings: { foreground: p.number } },
    ],
  };
}

/** Code in the river's own colours: summer water, leaves, autumn hills. */
export const RIVER_DAY = createTheme('river-day', 'light', {
  text: '#1c2b33',
  background: '#ebe4d2',
  comment: '#5f6458',
  keyword: '#175a6c',
  string: '#2f6330',
  number: '#a03416',
  function: '#74406a',
  type: '#7a4630',
});

/** The same on a winter night: ice, young leaves, lamplight, blossom. */
export const RIVER_NIGHT = createTheme('river-night', 'dark', {
  text: '#dbe6f5',
  background: '#0a1430',
  comment: '#8397b3',
  keyword: '#8fc0cc',
  string: '#a4cf5a',
  number: '#ffb15a',
  function: '#f3a5b4',
  type: '#f4efc4',
});
