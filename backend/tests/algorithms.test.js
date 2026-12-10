const { encodeBase62, decodeBase62, LRUCache } = require('../src/algorithms');

describe('Base62 Кодирование/Декодирование', () => {
    test('должен кодировать 0 как "0"', () => {
        expect(encodeBase62(0)).toBe('0');
    });

    test('должен кодировать малые числа (1-61)', () => {
        expect(encodeBase62(1)).toBe('1');
        expect(encodeBase62(9)).toBe('9');
        expect(encodeBase62(10)).toBe('a');
        expect(encodeBase62(35)).toBe('z');
        expect(encodeBase62(36)).toBe('A');
        expect(encodeBase62(61)).toBe('Z');
    });

    test('должен кодировать 62 как "10"', () => {
        expect(encodeBase62(62)).toBe('10');
    });

    test('должен кодировать большие числа', () => {
        expect(encodeBase62(123456789)).toBe('8M0kX');
        expect(encodeBase62(999999999999)).toBe('3w5e11264SG');
    });

    test('должен декодировать обратно в исходное число', () => {
        const testCases = [0, 1, 62, 123456789, 999999999999];
        testCases.forEach(num => {
            const encoded = encodeBase62(num);
            const decoded = decodeBase62(encoded);
            expect(decoded).toBe(num);
        });
    });

    test('должен декодировать строки в числа', () => {
        expect(decodeBase62('0')).toBe(0);
        expect(decodeBase62('1')).toBe(1);
        expect(decodeBase62('10')).toBe(62);
        expect(decodeBase62('8M0kX')).toBe(123456789);
    });

    test('должен работать с пограничными значениями', () => {
        // Максимальное безопасное целое число в JavaScript
        const maxSafe = Number.MAX_SAFE_INTEGER;
        const encoded = encodeBase62(maxSafe);
        const decoded = decodeBase62(encoded);
        expect(decoded).toBe(maxSafe);
    });
});

describe('LRU Cache', () => {
    let cache;

    beforeEach(() => {
        cache = new LRUCache(3); // Кэш на 3 элемента
    });

    test('должен возвращать null для несуществующего ключа', () => {
        expect(cache.get('nonexistent')).toBeNull();
    });

    test('должен добавлять и получать элементы', () => {
        cache.put('a', 1);
        cache.put('b', 2);
        cache.put('c', 3);

        expect(cache.get('a')).toBe(1);
        expect(cache.get('b')).toBe(2);
        expect(cache.get('c')).toBe(3);
    });

    test('должен обновлять значение существующего ключа', () => {
        cache.put('a', 1);
        cache.put('a', 10);
        expect(cache.get('a')).toBe(10);
    });

    test('должен вытеснять наименее используемый элемент при переполнении', () => {
        cache.put('a', 1);
        cache.put('b', 2);
        cache.put('c', 3);


        cache.put('d', 4);

        expect(cache.get('a')).toBeNull(); // 'a' вытеснен
        expect(cache.get('b')).toBe(2);
        expect(cache.get('c')).toBe(3);
        expect(cache.get('d')).toBe(4);
    });

    test('должен перемещать элемент в начало при чтении (make recently used)', () => {
        cache.put('a', 1);
        cache.put('b', 2);
        cache.put('c', 3);

        // Читаем 'a' - теперь он самый новый
        cache.get('a');

        // Добавляем 'd' - должен вытеснить 'b' (теперь самый старый)
        cache.put('d', 4);

        expect(cache.get('a')).toBe(1); // 'a' остался
        expect(cache.get('b')).toBeNull(); // 'b' вытеснен
        expect(cache.get('c')).toBe(3);
        expect(cache.get('d')).toBe(4);
    });

    test('должен удалять элементы', () => {
        cache.put('a', 1);
        cache.put('b', 2);

        cache.delete('a');
        expect(cache.get('a')).toBeNull();
        expect(cache.get('b')).toBe(2);
    });

    test('должен корректно работать при множественных операциях', () => {
        cache.put('a', 1);
        cache.put('b', 2);
        cache.put('c', 3);
        
        cache.get('a'); // a становится недавно использованным
        cache.get('b'); // b становится недавно использованным
        
        cache.put('d', 4); // вытесняет 'c' (самый старый)
        
        expect(cache.get('a')).toBe(1);
        expect(cache.get('b')).toBe(2);
        expect(cache.get('c')).toBeNull();
        expect(cache.get('d')).toBe(4);
    });
});