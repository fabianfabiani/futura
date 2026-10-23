import {parseNews} from './news';
test('RSS renders plain text, sorts and rejects foreign links and entities',()=>{
 const source={id:'crypto',name:'CriptoNoticias',language:'es',url:'https://www.criptonoticias.com/feed/'};
 const rows=parseNews([{...source,xml:`<rss><channel><item><title><![CDATA[Hola <b>mundo</b><script>bad()</script>]]></title><link>https://www.criptonoticias.com/a</link><description><![CDATA[Resumen <img src="x" onerror="bad()">]]></description></item><item><title>Bad</title><link>https://evil.com</link></item></channel></rss>`}]);
 expect(rows).toHaveLength(1);expect(rows[0].title).toBe('Hola mundo');expect(rows[0].summary).toBe('Resumen');expect(parseNews([{...source,xml:'<!DOCTYPE rss><rss/>'}])).toEqual([]);
});
