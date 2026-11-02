import {articleText,speechChunks} from './news';
test('article reading extracts body without scripts or navigation and chunks without truncation',()=>{
 const body='Texto público de una noticia suficientemente largo para leerlo. '.repeat(60);
 const text=articleText('<article><nav>NO LEER</nav><script>NO EJECUTAR</script><p>'+body+'</p></article>');
 expect(text).not.toContain('NO');expect(text).toBe(body.trim());const chunks=speechChunks(text);expect(chunks.length).toBeGreaterThan(1);expect(chunks.every(c=>c.length<=1700)).toBe(true);expect(chunks.join(' ')).toBe(text);
 expect(()=>articleText('<body><p>sin artículo</p></body>')).toThrow();
});
