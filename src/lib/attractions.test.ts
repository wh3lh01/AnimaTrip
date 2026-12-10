import { describe, expect, it } from 'vitest';
import { commonsThumb, parseWikidata, titleScore } from './attractions';

const b = (id: string, label: string, extra: Record<string, string> = {}) => ({
  item: { value: `http://www.wikidata.org/entity/${id}` },
  label: { value: label },
  ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, { value: v }])),
});

describe('parseWikidata', () => {
  it('monta passeios, tira duplicados, itens sem nome e o próprio lugar', () => {
    const out = parseWikidata(
      [
        b('Q1', 'Cristo Redentor', { desc: 'estátua', img: 'http://commons.wikimedia.org/wiki/Special:FilePath/C.jpg', article: 'https://pt.wikipedia.org/wiki/Cristo_Redentor' }),
        b('Q2', 'cristo redentor'),
        b('Q3', 'Q3'),
        b('Q4', 'Rio de Janeiro'),
        b('Q5', 'Pão de Açúcar'),
      ],
      'Rio de Janeiro',
    );
    expect(out.map((a) => a.name)).toEqual(['Cristo Redentor', 'Pão de Açúcar']);
    expect(out[0]).toMatchObject({ id: 'Q1', desc: 'estátua', url: 'https://pt.wikipedia.org/wiki/Cristo_Redentor' });
    expect(out[0].img).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/C.jpg/250px-C.jpg');
    expect(out[1].url).toBe('https://www.wikidata.org/wiki/Q5');
  });
  it('miniatura vai direto ao upload.wikimedia.org (caminho por MD5, como a Commons)', () => {
    expect(commonsThumb('http://commons.wikimedia.org/wiki/Special:FilePath/Belem%20Tower%20-%20April%202019%20%282%29.jpg')).toBe(
      'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b5/Belem_Tower_-_April_2019_(2).jpg/250px-Belem_Tower_-_April_2019_(2).jpg',
    );
    expect(commonsThumb('http://commons.wikimedia.org/wiki/Special:FilePath/Mapa.svg')).toMatch(/\/250px-Mapa\.svg\.png$/);
    expect(commonsThumb('http://commons.wikimedia.org/wiki/Special:FilePath/Scan.tif')).toBeUndefined();
  });
});

describe('titleScore', () => {
  it('ignora acentos e caixa; texto todo < palavras soltas < nada', () => {
    expect(titleScore('pao de acucar', 'Pão de Açúcar')).toBe(0);
    expect(titleScore('praia vermelha', 'Vermelha, Praia (Urca)')).toBe(1);
    expect(titleScore('praia vermelha', 'Copacabana')).toBe(2);
  });
});
