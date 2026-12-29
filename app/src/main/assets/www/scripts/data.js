(function (global) {
  'use strict';

  var STORAGE_KEY = 'our_hybrid_diary_v3';
  var VALID_TONES = { gold: true, rose: true, pearl: true };

  function computeDaysSince(isoDate) {
    var parsed = Date.parse((isoDate || '2022-05-04') + 'T00:00:00+05:30');
    if (!Number.isFinite(parsed)) {
      return 0;
    }
    return Math.max(0, Math.floor((Date.now() - parsed) / 86400000));
  }

  var DAYS_TOGETHER = computeDaysSince('2022-05-04');

  var RAW_DEFAULT_DATA = {
    meta: {
      partnerName: 'My Love',
      senderName: 'Always Yours',
      year: '2022 — 2027',
      anniversaryLabel: 'Together since 4 May 2022',
      startDate: '2022-05-04',
      anniversaryDate: '2027-05-04',
      heroEyebrow: 'Happy New Year 2027 · Our Shared Diary',
      heroTitle: 'Our Little World, Written Together',
      heroSubtitle:
        'A quiet place for both of us to step into 2027 — to keep our school days, that Shillong ride, late-night blanket calls, and every new day you and I want to remember, synced together on both our phones.',
      envelopeNote: 'Happy New Year — our shared diary awaits',
      closingTitle: "Here's to every page we write in 2027",
      closingSubtitle:
        'Whenever something sweet happens — big or small — write it here. My memories, your memories, our story in one place.',
      specialQuote: 'মই যে কিবা এটা দিম কৈ দিয়া নাছিলোঁ এতিয়া দিম',
      specialQuoteReply: 'কি? 😅',
      specialQuoteNote:
        'Shillong school trip · July 2025 — when you left me completely shocked and started our story all over again.',
      partNote: 'Hybrid Couple Diary · Write & sync with the same Gmail'
    },
    stats: [
      {
        id: 'days',
        value: DAYS_TOGETHER,
        suffix: '',
        label: 'Days since 4 May 2022',
        note: 'from school halls to right now'
      },
      {
        id: 'years',
        value: 5,
        suffix: '',
        label: 'Years by 4 May 2027',
        note: '4 May 2022 to 4 May 2027'
      },
      {
        id: 'waited',
        value: 320,
        suffix: '',
        label: 'Days waited before Dec 25',
        note: '10 and a half long months apart'
      },
      {
        id: 'meetings',
        value: 3,
        suffix: '',
        label: 'Meetings since July 2025',
        note: 'Shillong · Tree House · Preeti Resort'
      }
    ],
    chapters: [
      {
        id: 'class-8-10',
        season: 'Chapter 01',
        months: '2022 — 2024 · Class 8–10',
        title: 'Ups, Downs & Still Choosing Each Other',
        mood: 'Learning to stay',
        summary:
          'We started on 4 May 2022 — still one of my sweetest memories. Class 8, 9, and 10 weren’t always easy. There were misunderstandings, heartbreak, pain, and even a long pause when things felt quiet between us. Yet even after everything, we stayed calm and found our way back to each other again and again.',
        image: 'assets/memory_autumn.png',
        highlight:
          'What we went through back then didn’t break us — it taught us how to hold on calmly when it really matters.',
        quote: '',
        quoteNote: ''
      },
      {
        id: 'shillong-2025',
        season: 'Chapter 02',
        months: 'July 2025 · Shillong Trip',
        title: 'Where We Started Again',
        mood: 'Unforgettable return',
        summary:
          'After a long, long pause, we met again on the school trip to Shillong in July 2025 — and somehow, that very day, our love began all over again. On the ride back home, sitting right beside each other, you turned to me and dropped a line I will never forget for the rest of my life.',
        image: 'assets/memory_shillong.png',
        highlight:
          'Totally clueless, I just asked “কি?” 😅 — and the very next second, you kissed me and left me completely shocked and smiling the whole way home. 🤗',
        quote: 'মই যে কিবা এটা দিম কৈ দিয়া নাছিলোঁ এতিয়া দিম',
        quoteNote:
          'I asked “কি?” 😅 — totally clueless — and then suddenly that kiss left me completely shocked. (Roughly: “Remember I said I’d give you something and hadn’t yet? I’ll give it now.”)'
      },
      {
        id: 'long-distance',
        season: 'Chapter 03',
        months: 'Class 11 & 12 · Long Distance',
        title: 'Video Calls Under the Blanket',
        mood: 'Missing you quietly',
        summary:
          'The last two years have been the calmest, smoothest, and most grateful part of my life. Going from seeing each other at school every day to being in long distance hit hard — the missing you, the messages, the late-night video calls hiding under the blanket (the struggle is genuinely real). Still, singing songs for each other and watching the edits you make for me kept us feeling close.',
        image: 'assets/memory_videocall.png',
        highlight:
          'Even miles apart, hearing your voice on a muffled blanket call and watching the edits you put together makes the whole distance feel smaller.',
        quote: '',
        quoteNote: ''
      },
      {
        id: 'reunions-2026',
        season: 'Chapter 04',
        months: 'Feb & Dec 2026 · Reunions',
        title: 'Worth Every Day of Waiting',
        mood: 'Back together again',
        summary:
          'On 8 February 2026, we finally met in person and went on a date at Tree House Resort after months apart. Then came the longest wait of all — ten and a half months, 320 days — until 25 December 2026 at Preeti Resort. Seeing you again after waiting that long made every single quiet, impatient day worth it.',
        image: 'assets/memory_december.png',
        highlight:
          'Two dates in 2026 that reminded me how real this is — and this is only Part 1 before our fifth anniversary on 4 May 2027.',
        quote: '',
        quoteNote: ''
      }
    ],
    memories: [
      {
        id: 'mem-may4',
        title: 'Where It All Began',
        date: '4 May 2022',
        location: 'School Days',
        caption: 'The date we still hold close',
        story:
          '4 May 2022 — the day our story quietly started. Back then I didn’t know how many chapters, trips, pauses, calls, and years of growing up we would walk through together. I’m just really glad it was you.',
        image: 'assets/hero_sunset.png',
        tag: 'Beginning',
        author: 'Us',
        mood: 'Sweet',
        tilt: -2.0
      },
      {
        id: 'mem-school-years',
        title: 'Storms We Survived',
        date: '2022 — 2024',
        location: 'Class 8, 9 & 10',
        caption: 'Hard days, calm hearts',
        story:
          'Class 8 to 10 gave us plenty of ups and downs, real pain, heartbreak, and even time apart. None of it was simple, yet every time we slowed down and stayed calm, we chose each other again.',
        image: 'assets/memory_autumn.png',
        tag: 'Beginning',
        author: 'Him',
        mood: 'Grateful',
        tilt: 1.7
      },
      {
        id: 'mem-shillong',
        title: 'Return From Shillong',
        date: 'July 2025',
        location: 'Shillong School Trip',
        caption: '“কি? 😅” — completely shocked',
        story:
          'After such a long pause, meeting you on the Shillong trip brought our love right back to life. On the way home you said: “মই যে কিবা এটা দিম কৈ দিয়া নাছিলোঁ এতিয়া দিম” (basically, “I didn’t give you what I promised earlier — I’ll give it now”). I said “কি?” 😅 having no clue — and then you suddenly kissed me and left me stunned, shy, and grinning forever. 🤗',
        image: 'assets/memory_shillong.png',
        tag: 'Journey',
        author: 'Us',
        mood: 'Unforgettable',
        tilt: -1.6
      },
      {
        id: 'mem-blanket-calls',
        title: 'Blanket-Tent Video Calls',
        date: '2025 — 2026',
        location: 'Class 11 & 12 · Long Distance',
        caption: 'Whispered hellos past midnight',
        story:
          'Going from sitting in the same school to living on opposite ends of a screen wasn’t easy. Late-night video calls under the blanket — checking volume, shielding the light, trying not to wake anyone — the struggle was real, and still those hours were my favorite part of the day.',
        image: 'assets/memory_videocall.png',
        tag: 'Long Distance',
        author: 'Him',
        mood: 'Cozy',
        tilt: 2.1
      },
      {
        id: 'mem-songs-edits',
        title: 'Our Songs & Your Edits',
        date: 'Class 11 & 12',
        location: 'Across Messages',
        caption: 'Little ways we stayed close',
        story:
          'I sing for you, you sing for me, and somehow even through phone speakers it feels like being in the same room. And the edits you make for me — honestly, I replay them way more times than I admit. You put so much heart into the smallest things.',
        image: 'assets/memory_rainy.png',
        tag: 'Long Distance',
        author: 'Her',
        mood: 'Sweet',
        tilt: -1.9
      },
      {
        id: 'mem-treehouse',
        title: 'Tree House Resort Date',
        date: '8 February 2026',
        location: 'Tree House Resort',
        caption: 'Finally face to face again',
        story:
          'After months of screens and waiting, 8 February 2026 finally let us just sit across from each other in real life. No bad signal, no frozen frame — just a quiet, warm date that felt like breathing out properly again.',
        image: 'assets/memory_treehouse.png',
        tag: 'Reunion',
        author: 'Us',
        mood: 'Happy',
        tilt: 1.5
      },
      {
        id: 'mem-preeti',
        title: 'After 10½ Long Months',
        date: '25 December 2026',
        location: 'Preeti Resort',
        caption: '320 days of waiting, finally over',
        story:
          'Ten and a half months felt unbelievably long. Counting down days, missing you in quiet moments, holding onto calls and messages — and then on 25 December 2026 at Preeti Resort, seeing you standing there under the evening lights made every single day of waiting worth it.',
        image: 'assets/memory_december.png',
        tag: 'Reunion',
        author: 'Us',
        mood: 'Unforgettable',
        tilt: -2.2
      },
      {
        id: 'mem-part-one',
        title: 'Our First 2027 Pages',
        date: 'New Year 2027',
        location: 'Still Being Written',
        caption: 'Your turn to write with me',
        story:
          'These eight pages are just the beginning. In 2027, this is our shared diary — tap “Write an Event” anytime something sweet, funny, or unforgettable happens, and add your side of our story right beside mine.',
        image: 'assets/memory_flowers.png',
        tag: 'Forever',
        author: 'Us',
        mood: 'Dreamy',
        tilt: 1.6
      }
    ],
    traits: [
      {
        id: 'trait-1',
        number: '01',
        front: 'Choosing Each Other Again',
        back: 'Even after all the pain and pauses of Class 8–10, you stayed calm with me and never let us become strangers. Starting again with you meant everything.',
        tag: 'our roots'
      },
      {
        id: 'trait-2',
        number: '02',
        front: 'That Shillong Surprise',
        back: 'Sitting beside me on the ride home, saying “মই যে কিবা এটা দিম কৈ দিয়া নাছিলোঁ এতিয়া দিম” while I cluelessly asked “কি?” 😅 — easily one of my favorite core memories.',
        tag: 'july 2025'
      },
      {
        id: 'trait-3',
        number: '03',
        front: 'Blanket-Call Patience',
        back: 'Whispering under blankets at night, dealing with low battery and bad signal, just to see each other for ten more minutes. The struggle is real, and so is the love.',
        tag: 'long distance'
      },
      {
        id: 'trait-4',
        number: '04',
        front: 'Singing for Each Other',
        back: 'I love singing for you, and I love listening whenever you sing for me. Doesn’t matter if it’s perfect — your voice is always my favorite song.',
        tag: 'our songs'
      },
      {
        id: 'trait-5',
        number: '05',
        front: 'The Edits You Make Me',
        back: 'Every clip, song choice, and little transition you put together for me feels so thoughtful. I save them all and watch them whenever I miss you too much.',
        tag: 'so thoughtful'
      },
      {
        id: 'trait-6',
        number: '06',
        front: 'How Calm Class 11–12 Feels',
        back: 'After everything we went through early on, these last two years have been peaceful, steady, and genuinely happy. I’m really grateful I get to grow up beside you.',
        tag: 'grateful'
      }
    ],
    soundtrack: [
      {
        id: 'track-blanket',
        title: 'Under the Blanket',
        artist: 'Late-Night Video Calls',
        mood: 'Quiet midnight comfort',
        duration: '2:48',
        bpm: 70,
        notes: ['Fmaj7', 'Dm9', 'Bbmaj7', 'C6/9'],
        cover: 'assets/memory_videocall.png'
      },
      {
        id: 'track-shillong',
        title: 'Shillong Bus Ride',
        artist: 'July 2025 Tape',
        mood: 'Misty hills & butterflies',
        duration: '3:12',
        bpm: 66,
        notes: ['Cmaj9', 'Am9', 'Fmaj7#11', 'G6add9'],
        cover: 'assets/memory_shillong.png'
      },
      {
        id: 'track-treehouse',
        title: 'Tree House Morning',
        artist: '8 February 2026',
        mood: 'Warm sun & calm laughter',
        duration: '2:54',
        bpm: 64,
        notes: ['Ebmaj7', 'Cm9', 'Abmaj9', 'Bb13sus4'],
        cover: 'assets/memory_treehouse.png'
      },
      {
        id: 'track-preeti',
        title: 'Preeti Lights (Dec 25)',
        artist: 'After 320 Days Apart',
        mood: 'Warm reunion evening',
        duration: '3:24',
        bpm: 58,
        notes: ['Gmaj7', 'Em9', 'Cmaj9', 'D6add9'],
        cover: 'assets/memory_december.png'
      }
    ],
    letter: {
      salutation: 'Hey my love,',
      date: 'New Year 2027 · Our Shared Diary',
      paragraphs: [
        'Happy New Year, my love. I wanted to step into 2027 by making something quiet and permanent for us — not just a card you read once and close, but a real shared diary where both of us can write down our days, our photos, and every small thing we never want to forget.',
        'We’ve been part of each other’s lives since 4 May 2022, and honestly, even writing that date still makes me smile. Class 8, 9, and 10 had so many ups and downs, heartbreak, pain, and even a long pause between us. Still, we stayed calm and somehow kept choosing each other. And then in July 2025, on that school trip to Shillong, everything started again in the best way possible. I’ll never forget sitting beside you on the way home when you said “মই যে কিবা এটা দিম কৈ দিয়া নাছিলোঁ এতিয়া দিম” and I cluelessly asked “কি?” 😅 — and then you suddenly kissed me and left me completely shocked. 🤗',
        'These last two years in Class 11 and Class 12 have been so smooth, calm, and grounding. Going from seeing you at school every day to being in long distance hasn’t been easy at all — I miss you constantly. Those late-night video calls under the blanket (the struggle is really real), singing songs back and forth to each other, and watching the edits you make for me are honestly what kept my heart steady through the distance.',
        'Then came the days we finally got to be in the same place again: 8 February 2026 at Tree House Resort, and then waiting ten and a half long months — 320 days — until 25 December 2026 at Preeti Resort. Waiting that long felt heavy sometimes, I won’t lie, but seeing you again made every single day worth it.',
        'Now this diary belongs to both of us. Sign in with the same Gmail on your phone whenever you feel like it — add your own memories, your favorite songs, the funny little moments I miss, and every new day we share on our way to 4 May 2027 and beyond. Thank you for staying calm with me, for coming back to me, and for writing this story with me.'
      ],
      signoff: 'Always grateful for you,',
      signature: 'Always yours',
      postscript:
        'P.S. Whenever something sweet happens in 2027 — even a tiny midnight thought — leave it here for me to find. And yes, I still replay your edits and still smile at “কি? 😅” on the way back from Shillong.'
    },
    wishes: [
      {
        id: 'wish-1',
        text: 'Celebrate our 5th anniversary properly on 4 May 2027',
        x: 18,
        y: 28,
        tone: 'gold'
      },
      {
        id: 'wish-2',
        text: 'Never have to wait another 10 and a half months to meet again',
        x: 37,
        y: 22,
        tone: 'rose'
      },
      {
        id: 'wish-3',
        text: 'Take one more peaceful trip to the hills with zero rush',
        x: 56,
        y: 35,
        tone: 'pearl'
      },
      {
        id: 'wish-4',
        text: 'Fill Part 2, Part 3, and every chapter before 4 May 2027',
        x: 78,
        y: 26,
        tone: 'gold'
      },
      {
        id: 'wish-5',
        text: 'Keep singing songs for each other even when we’re no longer long distance',
        x: 28,
        y: 67,
        tone: 'pearl'
      },
      {
        id: 'wish-6',
        text: 'Sit side by side instead of hiding under a blanket for video calls',
        x: 70,
        y: 69,
        tone: 'rose'
      }
    ],
    deckHighlights: [
      {
        id: 'aura',
        title: 'From 4 May 2022',
        label: 'Still Choosing You',
        description:
          'Class 8–10 taught us patience; Class 11–12 gave us calm.'
      },
      {
        id: 'shillong',
        title: 'The Turning Point',
        label: 'Shillong, July 2025',
        description:
          'One ride back home, one unexpected kiss, and everything started again.'
      },
      {
        id: 'distance',
        title: 'Long Distance Mode',
        label: 'Calls Under the Blanket',
        description:
          'Songs sung back and forth, thoughtful edits, and missing you every day.'
      },
      {
        id: 'reunions',
        title: '2026 Reunions',
        label: 'Feb 8 & Dec 25',
        description:
          'Tree House Resort, then Preeti Resort after 320 days of waiting.'
      },
      {
        id: 'next',
        title: 'Part 1 of Our Story',
        label: 'Next Stop: 4 May 2027',
        description:
          'Five years together — with so many more chapters left to add.'
      }
    ]
  };

  function deepClone(value) {
    if (value === null || typeof value !== 'object') {
      return value;
    }
    if (Array.isArray(value)) {
      return value.map(deepClone);
    }
    var out = {};
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      out[key] = deepClone(value[key]);
    }
    return out;
  }

  function deepFreeze(obj) {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }
    Object.freeze(obj);
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      deepFreeze(obj[keys[i]]);
    }
    return obj;
  }

  var DEFAULT_DATA = deepFreeze(deepClone(RAW_DEFAULT_DATA));

  function isPlainObject(val) {
    return val !== null && typeof val === 'object' && !Array.isArray(val);
  }

  function safeString(val, fallback) {
    return typeof val === 'string' ? val : fallback;
  }

  function safeNumber(val, fallback, min, max) {
    var num = typeof val === 'number' ? val : parseFloat(val);
    if (!Number.isFinite(num)) {
      return fallback;
    }
    if (typeof min === 'number' && num < min) {
      return min;
    }
    if (typeof max === 'number' && num > max) {
      return max;
    }
    return num;
  }

  function safeStringArray(val, fallback) {
    if (!Array.isArray(val)) {
      return deepClone(fallback);
    }
    var result = [];
    for (var i = 0; i < val.length; i++) {
      if (typeof val[i] === 'string' && val[i].trim().length > 0) {
        result.push(val[i]);
      }
    }
    return result.length > 0 ? result : deepClone(fallback);
  }

  function sanitizeImage(val, fallback) {
    if (typeof val !== 'string') {
      return fallback;
    }
    var trimmed = val.trim();
    if (!trimmed) {
      return fallback;
    }
    // Reject potentially dangerous schemes like javascript:
    if (/^\s*javascript:/i.test(trimmed) || /^\s*vbscript:/i.test(trimmed)) {
      return fallback;
    }
    return trimmed;
  }

  function mergeObjectFields(source, defaults) {
    var out = deepClone(defaults);
    if (!isPlainObject(source)) {
      return out;
    }
    var keys = Object.keys(defaults);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      if (typeof defaults[key] === 'string') {
        out[key] = safeString(source[key], defaults[key]);
      } else if (typeof defaults[key] === 'number') {
        out[key] = safeNumber(source[key], defaults[key]);
      }
    }
    return out;
  }

  function mergeWithDefaults(input) {
    var base = deepClone(DEFAULT_DATA);
    if (!isPlainObject(input)) {
      return base;
    }

    base.meta = mergeObjectFields(input.meta, DEFAULT_DATA.meta);

    if (Array.isArray(input.stats) && input.stats.length > 0) {
      base.stats = input.stats
        .filter(isPlainObject)
        .map(function (item, idx) {
          var fb = DEFAULT_DATA.stats[idx] || {
            id: 'stat-' + (idx + 1),
            value: 0,
            suffix: '',
            label: 'Moment',
            note: ''
          };
          return {
            id: safeString(item.id, fb.id),
            value: Math.round(safeNumber(item.value, fb.value, 0, 9999999)),
            suffix: safeString(item.suffix, fb.suffix),
            label: safeString(item.label, fb.label),
            note: safeString(item.note, fb.note)
          };
        });
      if (base.stats.length === 0) {
        base.stats = deepClone(DEFAULT_DATA.stats);
      }
    }

    if (Array.isArray(input.chapters) && input.chapters.length > 0) {
      base.chapters = input.chapters
        .filter(isPlainObject)
        .map(function (item, idx) {
          var fb = DEFAULT_DATA.chapters[idx] || {
            id: 'chapter-' + (idx + 1),
            season: 'Chapter ' + String(idx + 1).padStart(2, '0'),
            months: '',
            title: 'A New Chapter',
            mood: 'Warm memory',
            summary: '',
            image: 'assets/memory_shillong.png',
            highlight: '',
            quote: '',
            quoteNote: ''
          };
          return {
            id: safeString(item.id, fb.id),
            season: safeString(item.season, fb.season),
            months: safeString(item.months, fb.months),
            title: safeString(item.title, fb.title),
            mood: safeString(item.mood, fb.mood),
            summary: safeString(item.summary, fb.summary),
            image: sanitizeImage(item.image, fb.image),
            highlight: safeString(item.highlight, fb.highlight),
            quote: safeString(item.quote, fb.quote || ''),
            quoteNote: safeString(item.quoteNote, fb.quoteNote || '')
          };
        });
      if (base.chapters.length === 0) {
        base.chapters = deepClone(DEFAULT_DATA.chapters);
      }
    }

    if (Array.isArray(input.memories)) {
      base.memories = input.memories
        .filter(isPlainObject)
        .map(function (item, idx) {
          var fb = DEFAULT_DATA.memories[idx % DEFAULT_DATA.memories.length];
          var mem = {
            id: safeString(item.id, 'mem-' + Date.now() + '-' + idx),
            title: safeString(item.title, fb.title),
            date: safeString(item.date, ''),
            location: safeString(item.location, ''),
            caption: safeString(item.caption, ''),
            story: safeString(item.story, ''),
            image: sanitizeImage(item.image, fb.image),
            tag: safeString(item.tag, 'Memory'),
            author: safeString(item.author, fb.author || 'Us'),
            mood: safeString(item.mood, fb.mood || 'Sweet'),
            tilt: safeNumber(item.tilt, idx % 2 === 0 ? -1.5 : 1.5, -6, 6)
          };
          if (typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder)) {
            mem.sortOrder = item.sortOrder;
          }
          if (typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) && item.createdAt > 0) {
            mem.createdAt = item.createdAt;
          }
          if (typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt) && item.updatedAt > 0) {
            mem.updatedAt = item.updatedAt;
          }
          return mem;
        });
    }

    if (Array.isArray(input.traits)) {
      base.traits = input.traits
        .filter(isPlainObject)
        .map(function (item, idx) {
          var num = String(idx + 1).padStart(2, '0');
          return {
            id: safeString(item.id, 'trait-' + (idx + 1)),
            number: safeString(item.number, num),
            front: safeString(item.front, 'Something Special'),
            back: safeString(item.back, ''),
            tag: safeString(item.tag, 'little thing')
          };
        });
    }

    if (Array.isArray(input.soundtrack) && input.soundtrack.length > 0) {
      base.soundtrack = input.soundtrack
        .filter(isPlainObject)
        .map(function (item, idx) {
          var fb = DEFAULT_DATA.soundtrack[idx % DEFAULT_DATA.soundtrack.length];
          return {
            id: safeString(item.id, fb.id),
            title: safeString(item.title, fb.title),
            artist: safeString(item.artist, fb.artist),
            mood: safeString(item.mood, fb.mood),
            duration: safeString(item.duration, fb.duration),
            bpm: Math.round(safeNumber(item.bpm, fb.bpm, 40, 180)),
            notes: safeStringArray(item.notes, fb.notes),
            cover: sanitizeImage(item.cover, fb.cover)
          };
        });
      if (base.soundtrack.length === 0) {
        base.soundtrack = deepClone(DEFAULT_DATA.soundtrack);
      }
    }

    if (isPlainObject(input.letter)) {
      base.letter = {
        salutation: safeString(input.letter.salutation, DEFAULT_DATA.letter.salutation),
        date: safeString(input.letter.date, DEFAULT_DATA.letter.date),
        paragraphs: safeStringArray(input.letter.paragraphs, DEFAULT_DATA.letter.paragraphs),
        signoff: safeString(input.letter.signoff, DEFAULT_DATA.letter.signoff),
        signature: safeString(input.letter.signature, DEFAULT_DATA.letter.signature),
        postscript: safeString(input.letter.postscript, DEFAULT_DATA.letter.postscript)
      };
    }

    if (Array.isArray(input.wishes)) {
      base.wishes = input.wishes
        .filter(isPlainObject)
        .map(function (item, idx) {
          var tone = typeof item.tone === 'string' && VALID_TONES[item.tone] ? item.tone : 'gold';
          return {
            id: safeString(item.id, 'wish-' + (idx + 1)),
            text: safeString(item.text, '').trim(),
            x: Math.round(safeNumber(item.x, 20 + ((idx * 17) % 65), 8, 92) * 10) / 10,
            y: Math.round(safeNumber(item.y, 20 + ((idx * 23) % 58), 12, 85) * 10) / 10,
            tone: tone
          };
        })
        .filter(function (wish) {
          return wish.text.length > 0;
        });
    }

    if (Array.isArray(input.deckHighlights) && input.deckHighlights.length > 0) {
      base.deckHighlights = input.deckHighlights
        .filter(isPlainObject)
        .map(function (item, idx) {
          var fb = DEFAULT_DATA.deckHighlights[idx % DEFAULT_DATA.deckHighlights.length];
          return {
            id: safeString(item.id, fb.id),
            title: safeString(item.title, fb.title),
            label: safeString(item.label, fb.label),
            description: safeString(item.description, fb.description)
          };
        });
      if (base.deckHighlights.length === 0) {
        base.deckHighlights = deepClone(DEFAULT_DATA.deckHighlights);
      }
    }

    return base;
  }

  function hasLocalStorage() {
    try {
      return typeof global.localStorage !== 'undefined' && global.localStorage !== null;
    } catch (_) {
      return false;
    }
  }

  function load() {
    if (!hasLocalStorage()) {
      return deepClone(DEFAULT_DATA);
    }
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return deepClone(DEFAULT_DATA);
      }
      var parsed = JSON.parse(raw);
      return mergeWithDefaults(parsed);
    } catch (_) {
      return deepClone(DEFAULT_DATA);
    }
  }

  function save(data) {
    if (!hasLocalStorage()) {
      return { ok: false, error: 'Local storage is unavailable in this browser.' };
    }
    try {
      var normalized = mergeWithDefaults(data);
      var serialized = JSON.stringify(normalized);
      global.localStorage.setItem(STORAGE_KEY, serialized);
      return { ok: true };
    } catch (err) {
      var message = 'Could not save changes locally.';
      if (
        err &&
        (err.name === 'QuotaExceededError' ||
          err.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
          err.code === 22 ||
          err.code === 1014)
      ) {
        message =
          'Browser storage is full. Try removing an older uploaded photo or exporting a backup JSON.';
      } else if (err && err.name === 'SecurityError') {
        message = 'Browser privacy settings blocked saving to local storage.';
      }
      return { ok: false, error: message };
    }
  }

  function reset() {
    if (hasLocalStorage()) {
      try {
        global.localStorage.removeItem(STORAGE_KEY);
      } catch (_) {
        // Ignore storage errors during reset
      }
    }
    return deepClone(DEFAULT_DATA);
  }

  function exportJson(data) {
    try {
      var payload = mergeWithDefaults(data || load());
      var text = JSON.stringify(payload, null, 2);
      var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'our-hybrid-diary-2027.json';
      anchor.rel = 'noopener';
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      global.setTimeout(function () {
        try {
          URL.revokeObjectURL(url);
        } catch (_) {
          // Ignore cleanup errors
        }
      }, 1000);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: (err && err.message) || 'Failed to export backup file.'
      };
    }
  }

  function importJson(jsonText) {
    if (typeof jsonText !== 'string' || !jsonText.trim()) {
      return { ok: false, data: null, error: 'The selected file is empty.' };
    }
    var parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (_) {
      return {
        ok: false,
        data: null,
        error: 'This file does not contain valid JSON.'
      };
    }
    if (!isPlainObject(parsed)) {
      return {
        ok: false,
        data: null,
        error: 'Expected a story JSON object with sections like meta, chapters, memories, or letter.'
      };
    }
    var merged = mergeWithDefaults(parsed);
    var saved = save(merged);
    if (!saved.ok) {
      return { ok: false, data: merged, error: saved.error };
    }
    return { ok: true, data: merged };
  }

  function fileToCompressedDataUrl(file, maxWidth, quality) {
    var targetMaxWidth = typeof maxWidth === 'number' && maxWidth > 100 ? maxWidth : 960;
    var targetQuality =
      typeof quality === 'number' && quality > 0.1 && quality <= 1 ? quality : 0.78;
    var MAX_FIRESTORE_DATA_URL_LEN = 550000;

    return new Promise(function (resolve, reject) {
      if (!file || typeof Blob === 'undefined' || !(file instanceof Blob)) {
        reject(new Error('Please choose a valid image file.'));
        return;
      }
      if (file.type && file.type.indexOf('image/') !== 0) {
        reject(new Error('Only image files (JPG, PNG, WebP) can be added.'));
        return;
      }

      var reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('Could not read the selected image file.'));
      };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () {
          reject(new Error('Could not decode this image. Try a JPG or PNG photo.'));
        };
        img.onload = function () {
          try {
            var srcW = img.naturalWidth || img.width;
            var srcH = img.naturalHeight || img.height;
            if (!srcW || !srcH) {
              reject(new Error('The image appears to be empty.'));
              return;
            }

            function renderScaled(maxW, q) {
              var scale = 1;
              if (srcW > maxW) {
                scale = maxW / srcW;
              }
              var maxHeight = Math.round(maxW * 1.45);
              if (srcH * scale > maxHeight) {
                scale = Math.min(scale, maxHeight / srcH);
              }

              var dstW = Math.max(1, Math.round(srcW * scale));
              var dstH = Math.max(1, Math.round(srcH * scale));

              var canvas = document.createElement('canvas');
              canvas.width = dstW;
              canvas.height = dstH;
              var ctx = canvas.getContext('2d');
              if (!ctx) {
                throw new Error('Image compression is not supported in this browser.');
              }

              // Fill warm linen backdrop so transparent PNGs compress cleanly to JPEG
              ctx.fillStyle = '#FBF7F2';
              ctx.fillRect(0, 0, dstW, dstH);
              ctx.imageSmoothingEnabled = true;
              ctx.imageSmoothingQuality = 'high';
              ctx.drawImage(img, 0, 0, dstW, dstH);

              var candidate = canvas.toDataURL('image/jpeg', q);
              try {
                var webp = canvas.toDataURL('image/webp', q);
                if (webp && webp.indexOf('data:image/webp') === 0 && webp.length < candidate.length) {
                  candidate = webp;
                }
              } catch (_) {
                // WebP unsupported, keep JPEG
              }
              return candidate;
            }

            var best = renderScaled(targetMaxWidth, targetQuality);

            // Recompress gently at lower quality if still large for Firestore documents
            var qualityPasses = [
              Math.min(targetQuality * 0.8, 0.65),
              0.52,
              0.42
            ];
            for (var i = 0; i < qualityPasses.length && best.length > MAX_FIRESTORE_DATA_URL_LEN; i++) {
              var qPass = renderScaled(targetMaxWidth, qualityPasses[i]);
              if (qPass.length < best.length) {
                best = qPass;
              }
            }

            // Final gentle downscale if a very detailed photo still exceeds 550,000 chars
            var widthPasses = [780, 640, 520];
            for (var j = 0; j < widthPasses.length && best.length > MAX_FIRESTORE_DATA_URL_LEN; j++) {
              var w = Math.min(targetMaxWidth, widthPasses[j]);
              var wPass = renderScaled(w, 0.62);
              if (wPass.length < best.length) {
                best = wPass;
              }
            }

            resolve(best);
          } catch (err) {
            reject(new Error((err && err.message) || 'Failed to compress image.'));
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  global.WrapData = {
    DEFAULT_DATA: DEFAULT_DATA,
    STORAGE_KEY: STORAGE_KEY,
    load: load,
    save: save,
    reset: reset,
    exportJson: exportJson,
    importJson: importJson,
    fileToCompressedDataUrl: fileToCompressedDataUrl
  };
})(window);
