const { encodeBase62, decodeBase62, LRUCache } = require('./algorithms');

describe('Алгоритмы', () => {
    test('Base62: 0, малые и большие числа', () => {
        expect(encodeBase62(0)).toBe('0');
        expect(encodeBase62(62)).toBe('10');
        expect(decodeBase62(encodeBase62(123456789))).toBe(123456789);
    });

    test('LRU Cache: добавление, чтение и вытеснение', () => {
        const lru = new LRUCache(2);
        lru.put('a', 1);
        lru.put('b', 2);
        expect(lru.get('a')).toBe(1); // 'a' теперь самый новый
        
        lru.put('c', 3); // Вытесняет 'b'
        expect(lru.get('b')).toBeNull();
        expect(lru.get('c')).toBe(3);
        expect(lru.get('a')).toBe(1);
    });
});
