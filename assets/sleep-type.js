/* Sleep Micro Tools — 1-Minute Sleep & Burnout Type Quiz
 *
 * 100% client-side. No answers are sent anywhere; the share link only carries
 * the resulting type in the URL (?r=owl), never any individual answer.
 * Quiz data and scoring are exposed on globalThis.SleepTypeQuiz for tests.
 *
 * Just for fun — this is not a medical or psychological diagnosis.
 */
(function (root) {
  'use strict';

  var TYPES = ['owl', 'sprinter', 'hibernator', 'drifter'];

  var DATA = {
    en: {
      types: {
        owl: {
          name: 'Owl Strategist',
          emoji: '🦉',
          tagline: 'Your best ideas arrive after midnight',
          desc: 'The world goes quiet and your mind finally switches on. You do your sharpest thinking late at night, you like a plan, and the 7 a.m. alarm is your natural enemy.',
          tips: [
            'Anchor your wake time: keep it within 30–60 minutes every day, weekends included, so your body stops fighting the alarm.',
            'Dim the lights about 90 minutes before bed — a late-night brain needs a sunset cue.',
            'Park big ideas on paper by 10 p.m. so your mind knows it is allowed to clock out.'
          ]
        },
        sprinter: {
          name: 'Restless Sprinter',
          emoji: '⚡',
          tagline: 'Tired body, racing mind',
          desc: 'You run hot. You get a lot done, but your engine does not have an off switch — your body is exhausted while your brain is still sprinting through tomorrow\u2019s list.',
          tips: [
            'Try a 30-minute brain dump: write tomorrow\u2019s list on paper so your mind can clock out.',
            'Cap caffeine early — make your last cup early afternoon.',
            'After your last screen, do 5 minutes of slow breathing or easy stretching.'
          ]
        },
        hibernator: {
          name: 'Deep Hibernator',
          emoji: '🐻',
          tagline: 'Sleep is your superpower',
          desc: 'You need more sleep than most, and you wake up slowly — but once you are down, you are down. That deep sleep is a real advantage; it just needs a good routine around it.',
          tips: [
            'Protect a consistent bedtime — your body repays routine with even deeper sleep.',
            'Put your alarm across the room and get bright light within 10 minutes of waking to cut the morning fog.',
            'Keep your bedroom cool and dark, and skip long late naps so evenings stay easy.'
          ]
        },
        drifter: {
          name: 'Twilight Drifter',
          emoji: '🌙',
          tagline: 'Your schedule floats with the day',
          desc: 'Some nights you are in bed early, some nights it is 3 a.m. Your body clock never quite knows what time it is — so energy comes and goes with no pattern.',
          tips: [
            'Pick one anchor first: the same wake time every day, even after a late night.',
            'Get 10 minutes of outdoor daylight soon after waking to reset your body clock.',
            'Set a lights-dim alarm 60 minutes before your target bedtime.'
          ]
        }
      },
      questions: [
        {
          q: 'No alarm tomorrow. When does your body naturally fall asleep?',
          options: [
            { k: 'owl', t: 'Well past midnight — my brain only gets interesting around 11 p.m.' },
            { k: 'sprinter', t: 'I\u2019m in bed early, but my thoughts keep sprinting for another hour.' },
            { k: 'hibernator', t: 'I\u2019m yawning by 10 and asleep the moment my head hits the pillow.' },
            { k: 'drifter', t: 'Honestly, it\u2019s a different time every night.' }
          ]
        },
        {
          q: 'How do weekday mornings usually feel?',
          options: [
            { k: 'sprinter', t: 'I\u2019m up instantly — and already mentally at work.' },
            { k: 'owl', t: 'Brutal. Nobody talks to me before my second coffee.' },
            { k: 'drifter', t: 'Depends which version of me wakes up today.' },
            { k: 'hibernator', t: 'Snooze-button roulette. Getting out of bed takes real negotiation.' }
          ]
        },
        {
          q: 'It\u2019s 2 p.m. — how are you doing?',
          options: [
            { k: 'hibernator', t: 'Fighting a serious post-lunch slump.' },
            { k: 'owl', t: 'Finally warming up. My best focus is still hours away.' },
            { k: 'sprinter', t: 'Wired on caffeine and bouncing between five tabs.' },
            { k: 'drifter', t: 'Honestly? Not sure what day it is.' }
          ]
        },
        {
          q: 'Something in your schedule changes last minute. What do you do?',
          options: [
            { k: 'owl', t: 'Re-plan it. My calendar is colour-coded for a reason.' },
            { k: 'drifter', t: 'Go with the flow. My bedtime will just float wherever the day goes.' },
            { k: 'sprinter', t: 'Cram it all in and sprint to the finish.' },
            { k: 'hibernator', t: 'Take a quick breather first, then deal with it slowly.' }
          ]
        },
        {
          q: 'How much sleep do you actually need to feel human?',
          options: [
            { k: 'sprinter', t: 'Six hours or less. I\u2019m \u201cfine\u201d. (I\u2019m not.)' },
            { k: 'hibernator', t: 'Nine-plus if I can get it. Eight is my bare minimum.' },
            { k: 'drifter', t: 'Who knows — every night is different.' },
            { k: 'owl', t: 'Around seven hours — ideally not before midnight.' }
          ]
        },
        {
          q: 'You wake up in the middle of the night. What\u2019s happening?',
          options: [
            { k: 'drifter', t: 'I check the time and have no idea if it\u2019s 1 a.m. or 4 a.m.' },
            { k: 'hibernator', t: 'I barely stir — I might not even remember it.' },
            { k: 'owl', t: 'I jot down a random idea, then fall back asleep in minutes.' },
            { k: 'sprinter', t: 'My brain goes wide awake, replaying conversations and tomorrow\u2019s to-do list.' }
          ]
        },
        {
          q: 'What does your ideal evening wind-down look like?',
          options: [
            { k: 'sprinter', t: 'Clear the to-do list, squeeze in a workout, then one more \u201cquick\u201d email.' },
            { k: 'owl', t: 'Lights low, music on — my brain at its most creative after 10 p.m.' },
            { k: 'hibernator', t: 'Blanket, snack, warm shower — asleep on the sofa by 10.' },
            { k: 'drifter', t: 'Start winding down\u2026 and suddenly it\u2019s 3 a.m.' }
          ]
        },
        {
          q: 'How does burnout usually show up for you?',
          options: [
            { k: 'drifter', t: 'Days blur together and I lose track of any routine.' },
            { k: 'owl', t: 'I go quiet and disappear into late-night screen time.' },
            { k: 'sprinter', t: 'Short fuse, racing heart — I can\u2019t switch off even when I\u2019m exhausted.' },
            { k: 'hibernator', t: 'I want to sleep forever and everything feels heavy.' }
          ]
        }
      ],
      ui: {
        progress: function (n, total) {
          return 'Question ' + n + ' of ' + total;
        },
        back: '← Back',
        yourType: 'Your sleep type',
        matchTitle: 'How your answers matched up',
        habitsTitle: '3 tiny habits for your type',
        sharedBanner: 'A friend shared this result — take the quiz to find your own sleep type.',
        takeQuizCta: 'Take the quiz →',
        copyBtn: 'Copy result',
        copiedMsg: 'Copied!',
        copyFailMsg:
          'Could not copy automatically — the text is selected below. Press Ctrl/Cmd+C to copy.',
        shareX: 'Share on X',
        retake: '↻ Retake the quiz',
        copyText: function (t, url) {
          return (
            'My sleep & burnout type: ' +
            t.name +
            ' ' +
            t.emoji +
            ' — \u201c' +
            t.tagline +
            '\u201d\nTake the 1-minute quiz: ' +
            url
          );
        },
        shareText: function (t) {
          return (
            'I\u2019m ' + t.name + ' ' + t.emoji + ' on the 1-Minute Sleep & Burnout Type Quiz. What\u2019s yours?'
          );
        }
      }
    },

    ja: {
      types: {
        owl: {
          name: 'フクロウ戦略家',
          emoji: '🦉',
          tagline: '夜が本番の晩成型',
          desc: '世界が静かになってから、あなたの頭は本領を発揮します。夜ふかしは最高のひらめきタイム。ただし朝の目覚まし時計は天敵です。',
          tips: [
            '起床時間を平日・休日ともに30〜60分以内にそろえる。まずはそこから体内時計を味方に。',
            '就寝90分前から照明を少しずつ落として、夜型の脳に「もう夜」の合図を。',
            '夜にひらめいたことは紙に書き出してから布団へ。頭の中でループさせない。'
          ]
        },
        sprinter: {
          name: 'せっかちスプリンター',
          emoji: '⚡',
          tagline: '体はぐったり、頭はフル運転',
          desc: 'やることが多く、いつも全力で走り続けるタイプ。体は疲れているのに、頭のエンジンがなかなか切れません。',
          tips: [
            '寝る30分前に紙へ書き出す「ブレインダンプ」。明日のタスクを頭の外に出して休ませて。',
            'カフェインは早めに切り上げ。午後の早い時間までを目安に。',
            '最後のスクリーンのあとに5分だけ、ゆっくり呼吸かストレッチを。'
          ]
        },
        hibernator: {
          name: 'ぐっすりハイバネーター',
          emoji: '🐻',
          tagline: '眠りは最高の武器',
          desc: 'ほかの人より長く寝ないと元気が出ない、熟睡タイプ。朝はなかなか起きられないけれど、深い眠りはあなたの大きな強みです。',
          tips: [
            '就寝時間を毎日ほぼ同じに。規則正しさが深い眠りをさらに良くします。',
            '目覚ましは部屋の反対側に置き、起きたら10分以内に光を浴びて、ぼんやりをリセット。',
            '寝室は涼しく暗く。遅い時間の長い昼寝は、夜の眠りを邪魔します。'
          ]
        },
        drifter: {
          name: 'たそがれドリフター',
          emoji: '🌙',
          tagline: 'リズムは風まかせ',
          desc: '寝る時間が日によってころころ変わるタイプ。早い夜もあれば午前3時の夜もあり、体が今何時なのか見失いがちです。',
          tips: [
            'まずは起床時間だけ、毎日同じに。遅く寝ても起きる時間は変えない。',
            '起きたら10分、外の光を浴びて体内時計をリセット。',
            '目標の就寝時刻の60分前に、「照明を落とす」アラームをセット。'
          ]
        }
      },
      questions: [
        {
          q: '明日は目覚ましなし。自然に眠りに落ちるのはいつ？',
          options: [
            { k: 'owl', t: '深夜0時をまわってから。夜11時ごろから頭が冴えてくる。' },
            { k: 'sprinter', t: '早めに布団に入るのに、頭の中はまだ一日を走り回っている。' },
            { k: 'hibernator', t: '夜10時にはもうあくび。布団に入ると一瞬で眠る。' },
            { k: 'drifter', t: '正直、毎晩バラバラ。' }
          ]
        },
        {
          q: '平日の朝はどんな気分？',
          options: [
            { k: 'sprinter', t: '起きた瞬間にスイッチON。頭はもう仕事や学校のことを考えている。' },
            { k: 'owl', t: '最悪。コーヒー1杯目が終わるまで話しかけないで。' },
            { k: 'drifter', t: 'どの自分が起きるかは、その日次第。' },
            { k: 'hibernator', t: 'スヌーズと真剣交渉。布団から出るのに時間がかかる。' }
          ]
        },
        {
          q: '午後2時。あなたは今どんな状態？',
          options: [
            { k: 'hibernator', t: '午後のだるさと真剣勝負。' },
            { k: 'owl', t: 'ようやく調子が出てきた。本領発揮はまだ先。' },
            { k: 'sprinter', t: 'カフェインで全開。5つのタブを行ったり来たり。' },
            { k: 'drifter', t: '今日が何曜日か、一瞬わからなくなる。' }
          ]
        },
        {
          q: '予定が急に変わったとき、どうする？',
          options: [
            { k: 'owl', t: 'カレンダーを色分けし直して、計画を組み替える。' },
            { k: 'drifter', t: '流れに任せる。寝る時間もその日の流れで決まる。' },
            { k: 'sprinter', t: '全部を一気に詰め込んで、とにかく走り切る。' },
            { k: 'hibernator', t: 'まずは一休み。落ち着いてからゆっくり取りかかる。' }
          ]
        },
        {
          q: '朝すっきり起きるには、何時間眠る必要がある？',
          options: [
            { k: 'sprinter', t: '6時間以下でも「平気」（たぶん平気じゃない）。' },
            { k: 'hibernator', t: 'できれば9時間以上。8時間は最低ライン。' },
            { k: 'drifter', t: 'よくわからない。夜ごとに全然違うから。' },
            { k: 'owl', t: '7時間くらい。できれば0時より前に寝られたら奇跡。' }
          ]
        },
        {
          q: '夜中に目が覚めたら、何が起きている？',
          options: [
            { k: 'drifter', t: '時計を見て、いま午前1時なのか4時なのかわからなくなる。' },
            { k: 'hibernator', t: 'ほとんど気づかない。起きたことすら覚えていないかも。' },
            { k: 'owl', t: 'ふと浮かんだアイデアをメモして、数分でまた眠る。' },
            { k: 'sprinter', t: '頭が完全に覚醒して、今日の会話や明日のタスクをリプレイ。' }
          ]
        },
        {
          q: '理想の夜の過ごし方は？',
          options: [
            { k: 'sprinter', t: 'やることを片付けて軽く運動、それから「ちょっとだけ」メール確認。' },
            { k: 'owl', t: '照明を落として音楽を流し、静かな夜に頭をフル回転。' },
            { k: 'hibernator', t: '毛布とスナック、ぬるめのシャワー。ソファで10時には夢の中。' },
            { k: 'drifter', t: 'ぼちぼち寝ようかな…と思っていたら、気づけば午前3時。' }
          ]
        },
        {
          q: 'バーンアウト（燃え尽き）は、あなたにどう現れる？',
          options: [
            { k: 'drifter', t: '日々がぼんやり溶け合って、生活リズムを見失う。' },
            { k: 'owl', t: '口数が減って、深夜のスクリーンタイムに沈みがち。' },
            { k: 'sprinter', t: 'イライラしやすく、動悸がして、疲れてもスイッチが切れない。' },
            { k: 'hibernator', t: 'とにかく眠りたい。何をするにも体が重い。' }
          ]
        }
      ],
      ui: {
        progress: function (n, total) {
          return '質問 ' + n + ' / ' + total;
        },
        back: '← 戻る',
        yourType: 'あなたの睡眠タイプ',
        matchTitle: '回答の傾向',
        habitsTitle: 'あなたのタイプに合わせた小さな習慣ヒント3つ',
        sharedBanner: '友だちがシェアした結果です。あなたも診断して、自分のタイプを見つけてみましょう。',
        takeQuizCta: '診断をはじめる →',
        copyBtn: '結果をコピー',
        copiedMsg: 'コピーしました',
        copyFailMsg:
          '自動でコピーできませんでした。下のテキストが選択されています。手動でコピーしてください。',
        shareX: 'Xでシェア',
        retake: '↻ もう一度診断する',
        copyText: function (t, url) {
          return (
            '私の睡眠タイプは【' +
            t.name +
            '】' +
            t.emoji +
            '（' +
            t.tagline +
            '）。\n1分でできる睡眠・バーンアウトタイプ診断 → ' +
            url
          );
        },
        shareText: function (t) {
          return (
            '私の睡眠タイプは【' + t.name + '】' + t.emoji + '（' + t.tagline + '）。あなたは？'
          );
        }
      }
    }
  };

  /* Counts each archetype and picks the winner.
   * Ties are broken by the last answer (burnout question) when it is one of the
   * tied types, otherwise by the fixed TYPES order. */
  function scoreQuiz(answerKeys, tieKey) {
    var counts = { owl: 0, sprinter: 0, hibernator: 0, drifter: 0 };
    var i;
    for (i = 0; i < answerKeys.length; i += 1) {
      var key = answerKeys[i];
      if (Object.prototype.hasOwnProperty.call(counts, key)) {
        counts[key] += 1;
      }
    }
    var best = 0;
    TYPES.forEach(function (t) {
      if (counts[t] > best) best = counts[t];
    });
    var tied = TYPES.filter(function (t) {
      return counts[t] === best;
    });
    var winner = tieKey && tied.indexOf(tieKey) !== -1 ? tieKey : tied[0];
    return { winner: winner, counts: counts, max: best };
  }

  var api = {
    TYPES: TYPES,
    DATA: DATA,
    scoreQuiz: scoreQuiz
  };

  root.SleepTypeQuiz = api;

  /* One-tap share loop (2026-12-28): X intent = result text + attributed tool URL */
  function withShareUtm(url) {
    return url + (url.indexOf('?') === -1 ? '?' : '&') + 'utm_source=x_share&utm_medium=tool_share';
  }
  function shareIntentUrl(text, url) {
    return 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url);
  }

  /* ---------- DOM glue ---------- */

  function initDom() {
    var doc = document;
    var htmlLang = (doc.documentElement.getAttribute('lang') || 'en').toLowerCase();
    var lang = htmlLang.indexOf('ja') === 0 ? 'ja' : 'en';
    var D = DATA[lang];
    var U = D.ui;
    var Q = D.questions;

    function el(id) {
      return doc.getElementById(id);
    }

    var views = {
      intro: el('view-intro'),
      play: el('view-play'),
      result: el('view-result')
    };
    if (!views.intro || !views.play || !views.result) {
      return;
    }

    var els = {
      startBtn: el('btn-start'),
      progressLabel: el('progress-label'),
      progressPct: el('progress-pct'),
      progressBar: el('progress-bar'),
      question: el('question-text'),
      options: el('options'),
      backBtn: el('btn-back'),
      resultEyebrow: el('result-eyebrow'),
      resultEmoji: el('result-emoji'),
      resultName: el('result-name'),
      resultTag: el('result-tag'),
      resultDesc: el('result-desc'),
      shareBanner: el('share-banner'),
      shareBannerText: el('share-banner-text'),
      takeFromSharedBtn: el('btn-take-from-shared'),
      match: el('match'),
      matchTitle: el('match-title'),
      matchBars: el('match-bars'),
      habitsTitle: el('habits-title'),
      tipsList: el('result-tips'),
      copyBtn: el('btn-copy'),
      shareX: el('btn-share-x'),
      retakeBtn: el('btn-retake'),
      copyFeedback: el('copy-feedback'),
      copyFallback: el('copy-fallback')
    };

    var state = { index: 0, answers: [], currentResultKey: null };
    var feedbackTimer = null;

    /* Static labels that belong to the quiz script */
    els.startBtn.textContent = U.takeQuizCta;
    els.backBtn.textContent = U.back;
    els.matchTitle.textContent = U.matchTitle;
    els.habitsTitle.textContent = U.habitsTitle;
    els.shareBannerText.textContent = U.sharedBanner;
    els.takeFromSharedBtn.textContent = U.takeQuizCta;
    els.copyBtn.textContent = U.copyBtn;
    els.shareX.textContent = U.shareX;
    els.retakeBtn.textContent = U.retake;

    function showView(name) {
      Object.keys(views).forEach(function (k) {
        views[k].hidden = k !== name;
      });
      try {
        window.scrollTo(0, 0);
      } catch (err) {
        /* ignore */
      }
    }

    function buildShareUrl(typeKey) {
      var base = location.href.split('#')[0].split('?')[0];
      return base + '?r=' + encodeURIComponent(typeKey);
    }

    function renderQuestion() {
      var i = state.index;
      var q = Q[i];
      var pct = Math.round(((i + 1) / Q.length) * 100);

      els.progressLabel.textContent = U.progress(i + 1, Q.length);
      els.progressPct.textContent = pct + '%';
      els.progressBar.style.width = pct + '%';
      els.question.textContent = q.q;

      els.options.textContent = '';
      var letters = ['A', 'B', 'C', 'D'];
      q.options.forEach(function (opt, idx) {
        var btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'option';
        btn.setAttribute('data-key', opt.k);
        var picked = state.answers[i] === opt.k;
        if (picked) btn.classList.add('is-picked');
        btn.setAttribute('aria-pressed', picked ? 'true' : 'false');

        var keySpan = doc.createElement('span');
        keySpan.className = 'option-key';
        keySpan.setAttribute('aria-hidden', 'true');
        keySpan.textContent = letters[idx];

        var textSpan = doc.createElement('span');
        textSpan.className = 'option-text';
        textSpan.textContent = opt.t;

        btn.appendChild(keySpan);
        btn.appendChild(textSpan);
        btn.addEventListener('click', function () {
          choose(opt.k);
        });
        els.options.appendChild(btn);
      });

      els.backBtn.hidden = i === 0;
      try {
        els.question.focus({ preventScroll: true });
      } catch (err) {
        /* older browsers: skip focus management */
      }
    }

    function choose(key) {
      state.answers[state.index] = key;
      if (state.index < Q.length - 1) {
        state.index += 1;
        renderQuestion();
      } else {
        finish();
      }
    }

    function finish() {
      var tieKey = state.answers[Q.length - 1];
      var res = scoreQuiz(state.answers, tieKey);
      renderResult(res.winner, res.counts, { shared: false });
      showView('result');
      try {
        history.replaceState(null, '', '?r=' + encodeURIComponent(res.winner));
      } catch (err) {
        /* file:// or sandboxed contexts */
      }
    }

    function startQuiz() {
      state.index = 0;
      state.answers = [];
      state.currentResultKey = null;
      try {
        history.replaceState(null, '', location.pathname + location.hash);
      } catch (err) {
        /* ignore */
      }
      showView('play');
      renderQuestion();
    }

    function renderResult(typeKey, counts, opts) {
      var t = D.types[typeKey];
      if (!t) return;
      state.currentResultKey = typeKey;

      views.result.setAttribute('data-type', typeKey);
      els.resultEyebrow.textContent = U.yourType;
      els.resultEmoji.textContent = t.emoji;
      els.resultName.textContent = t.name;
      els.resultTag.textContent = t.tagline;
      els.resultDesc.textContent = t.desc;
      els.shareBanner.hidden = !opts.shared;
      els.retakeBtn.hidden = !!opts.shared;
      els.takeFromSharedBtn.hidden = !opts.shared;

      if (counts) {
        els.match.hidden = false;
        els.matchBars.textContent = '';
        var total = 0;
        TYPES.forEach(function (k) {
          total += counts[k] || 0;
        });
        if (total === 0) total = 1;
        TYPES.forEach(function (k) {
          var pct = Math.round(((counts[k] || 0) / total) * 100);
          var row = doc.createElement('div');
          row.className = 'match-row' + (k === typeKey ? ' is-top' : '');
          row.setAttribute('data-type', k);

          var nameSpan = doc.createElement('span');
          nameSpan.textContent = D.types[k].name;
          var pctSpan = doc.createElement('span');
          pctSpan.textContent = pct + '%';
          var track = doc.createElement('span');
          track.className = 'match-track';
          var fill = doc.createElement('span');
          fill.className = 'match-fill';
          fill.style.width = pct + '%';
          track.appendChild(fill);

          row.appendChild(nameSpan);
          row.appendChild(pctSpan);
          row.appendChild(track);
          els.matchBars.appendChild(row);
        });
      } else {
        els.match.hidden = true;
      }

      els.tipsList.textContent = '';
      t.tips.forEach(function (tip) {
        var li = doc.createElement('li');
        li.textContent = tip;
        els.tipsList.appendChild(li);
      });

      var shareUrl = buildShareUrl(typeKey);
      els.shareX.href = shareIntentUrl(U.shareText(t), withShareUtm(shareUrl));
      els.copyBtn.textContent = U.copyBtn;
      els.copyFeedback.textContent = '';
      els.copyFeedback.classList.remove('is-error');
      els.copyFallback.hidden = true;
      els.copyFallback.value = '';

      /* Keep the shared type when switching language */
      var alt = doc.querySelector('[data-alt-lang]');
      if (alt) {
        var base = alt.getAttribute('href').split('?')[0];
        alt.setAttribute('href', base + '?r=' + encodeURIComponent(typeKey));
      }
    }

    function legacyCopy(text) {
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      doc.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        ta.setSelectionRange(0, text.length);
      } catch (err) {
        /* ignore */
      }
      var ok = false;
      try {
        ok = doc.execCommand('copy');
      } catch (err) {
        ok = false;
      }
      doc.body.removeChild(ta);
      return ok;
    }

    function copyText(text) {
      if (navigator.clipboard && window.isSecureContext) {
        return navigator.clipboard.writeText(text).then(
          function () {
            return true;
          },
          function () {
            return legacyCopy(text);
          }
        );
      }
      return Promise.resolve(legacyCopy(text));
    }

    els.startBtn.addEventListener('click', startQuiz);
    els.takeFromSharedBtn.addEventListener('click', startQuiz);
    els.retakeBtn.addEventListener('click', startQuiz);
    els.backBtn.addEventListener('click', function () {
      if (state.index > 0) {
        state.index -= 1;
        renderQuestion();
      }
    });

    els.copyBtn.addEventListener('click', function () {
      if (!state.currentResultKey) return;
      var t = D.types[state.currentResultKey];
      var text = U.copyText(t, buildShareUrl(state.currentResultKey));
      copyText(text).then(function (ok) {
        if (feedbackTimer) {
          clearTimeout(feedbackTimer);
          feedbackTimer = null;
        }
        if (ok) {
          els.copyFeedback.textContent = U.copiedMsg;
          els.copyFeedback.classList.remove('is-error');
          els.copyFallback.hidden = true;
          feedbackTimer = setTimeout(function () {
            els.copyFeedback.textContent = '';
          }, 2500);
        } else {
          els.copyFeedback.textContent = U.copyFailMsg;
          els.copyFeedback.classList.add('is-error');
          els.copyFallback.hidden = false;
          els.copyFallback.value = text;
          try {
            els.copyFallback.focus();
            els.copyFallback.select();
          } catch (err) {
            /* ignore */
          }
        }
      });
    });

    /* Shared result link: /sleep-type.html?r=owl */
    var sharedKey = null;
    try {
      sharedKey = new URLSearchParams(location.search).get('r');
    } catch (err) {
      sharedKey = null;
    }
    if (sharedKey && Object.prototype.hasOwnProperty.call(D.types, sharedKey)) {
      renderResult(sharedKey, null, { shared: true });
      showView('result');
    } else {
      showView('intro');
    }
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initDom);
    } else {
      initDom();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
