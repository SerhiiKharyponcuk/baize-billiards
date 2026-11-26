# Промпт для BAIZE

Створи браузерну більярдну гру BAIZE українською мовою. Гравці мають відчути, що вони за справжнім більярдним столом у вечірньому клубі. Головний екран одразу показує стіл, учасників і керування ударом.

## Гра

- Додай двобій у «вісімку» та клубний матч для 3–6 людей. У клубному матчі кожна легально забита прицільна куля дає очко. Гравці ходять по колу, а за нічиєї лідери грають вирішальну кулю. Обидва режими мають працювати на одному пристрої та в кімнаті за кодом.
- Збережи фізику ковзання, кочення, зіткнень, обертання, бортів і луз. Покажи рух кия перед ударом, обертання куль під час кочення, падіння в лузу й плавну зміну камери. Додай окремі звуки кия, зіткнення куль, борту та лузи.
- Зобрази стіл у 3D із сукном, деревом, окантовкою луз, блискучими кулями, м’якими тінями та теплим клубним світлом. Дай гравцеві перспективний ракурс, вигляд зверху й вид від кия. Керування має залишатися точним під час зміни ракурсу.

## Сервер і акаунти

- Сервер створює кімнати, резервує місця, перевіряє чергу, сам розраховує підсумок удару й синхронізує рахунок для всіх. Повтор запиту не має давати подвійний удар або подвійні очки.
- Додай реєстрацію, вхід, вихід і профіль за іменем користувача. Паролі хешуються, сеанси можна відкликати. Користувач може повернутися на своє місце після оновлення сторінки. Гостьовий режим доступний без акаунта.
- Гра має запускатися локально у Windows. Перевір нову кімнату щонайменше з трьома незалежними клієнтами, проходження черги, відновлення сеансу та запуск 3D-сцени в браузері.

## Промпт фону арени для ImageGen

> Use case: photorealistic-natural. Asset: wide cinematic backdrop for the BAIZE browser pool game. A warmly lit contemporary European billiards club at night, viewed from just above table height, walnut paneling, moody petrol-blue ambient light and three soft amber pendant lamps. One casually dressed adult billiards player in a dark shirt stands at the right edge holding a cue vertically, poised and watching. The focus is room atmosphere. Keep the middle and left lower half uncluttered and dark so live 3D gameplay can sit in front of it. Landscape ultra-wide composition with realistic cinematography, practical lighting, natural anatomy, no lettering, no logos, no scoreboard or UI, no pool table in the foreground.
