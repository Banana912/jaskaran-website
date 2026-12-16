/*
 * Resume terminal — a small, dependency-free fake shell.
 *
 * Mounts into any element with [data-resume-terminal] and reads its content
 * from window.RESUME_TERMINAL (see terminal-content.js). Everything lives in
 * memory: the current directory and command history reset on reload.
 *
 * How the prompt works: the real <input> sits invisibly on top of a "mirror"
 * that draws the typed text plus a block cursor. That keeps native typing,
 * on-screen keyboards and screen readers working while still looking like a
 * terminal.
 */
(function () {
  'use strict';

  var MAX_BLOCKS = 300; // scrollback: oldest command outputs are dropped past this

  // Matches emails, bare/https domains on common TLDs and AU mobile numbers,
  // so contact details printed by `cat` become clickable.
  var LINK_RE = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|((?:https?:\/\/)?(?:[\w-]+\.)+(?:com|au|org|net|io|dev)(?:\/[\w\-.~/%?=&#]*)?)|(\b04\d{2} ?\d{3} ?\d{3}\b)/g;

  var uid = 0;

  // ---------- filesystem helpers ----------

  function isLink(node) {
    return node !== null && typeof node === 'object' && Object.prototype.hasOwnProperty.call(node, 'link');
  }
  function isDir(node) {
    return node !== null && typeof node === 'object' && !isLink(node);
  }
  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  // ---------- DOM helpers ----------

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  // Appends `text` to `parent`, turning `backticked` bits into command
  // styling and emails/URLs/phone numbers into links. Never uses innerHTML,
  // so nothing a visitor types can inject markup.
  function appendRich(parent, text) {
    String(text).split(/`([^`]+)`/).forEach(function (part, i) {
      if (i % 2 === 1) {
        parent.appendChild(el('code', 'term-cmd', part));
      } else {
        appendLinkified(parent, part);
      }
    });
    return parent;
  }

  function appendLinkified(parent, text) {
    var last = 0;
    text.replace(LINK_RE, function (match, email, url, phone, offset) {
      var trimmed = match.replace(/[.,;:]+$/, '');
      parent.appendChild(document.createTextNode(text.slice(last, offset)));
      var a = el('a', null, trimmed);
      if (email) {
        a.href = 'mailto:' + trimmed;
      } else if (phone) {
        a.href = 'tel:' + trimmed.replace(/\s/g, '');
      } else {
        a.href = /^https?:\/\//.test(trimmed) ? trimmed : 'https://' + trimmed;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      }
      parent.appendChild(a);
      last = offset + trimmed.length;
      return match;
    });
    parent.appendChild(document.createTextNode(text.slice(last)));
  }

  // ---------- the terminal ----------

  function ResumeTerminal(root, data) {
    this.root = root;
    this.data = data;
    this.cwd = []; // path segments below ~
    this.block = null; // output block for the command being run
    this.history = []; // previous command lines, oldest first
    this.histIndex = 0; // position while browsing history with Up/Down
    this.draft = ''; // what was typed before Up was first pressed
    this.id = 'term-' + (++uid);

    this.commands = this.buildCommands();
    this.eggs = this.buildEasterEggs();
    this.render();
    this.banner();
  }

  ResumeTerminal.prototype.buildCommands = function () {
    var t = this;
    // Order here is the order `help` lists them in.
    return {
      help:   { args: '',        desc: 'list available commands',             run: function ()  { t.help(); } },
      ls:     { args: '[dir]',   desc: 'list a directory',                    run: function (a) { t.ls(a); } },
      cd:     { args: '<dir>',   desc: 'change directory (cd .. / cd ~)',     run: function (a) { t.cd(a); } },
      pwd:    { args: '',        desc: 'print the current directory',         run: function ()  { t.pwd(); } },
      cat:    { args: '<file>',  desc: 'print a file',                        run: function (a) { t.cat(a); } },
      tree:   { args: '[dir]',   desc: 'show everything as a tree',           run: function (a) { t.tree(a); } },
      open:   { args: '<file>',  desc: 'open a link (resume.pdf, github.url…)', run: function (a) { t.open(a); } },
      whoami: { args: '',        desc: 'one line about me',                   run: function ()  { t.print(t.data.whoami); } },
      clear:  { args: '',        desc: 'clear the screen',                    run: function ()  { t.clear(); } },
    };
  };

  // Hidden commands: not in `help` or Tab completion.
  ResumeTerminal.prototype.buildEasterEggs = function () {
    var t = this;
    return {
      sudo: function () {
        t.error(t.data.user + ' is not in the sudoers file. This incident will be reported.');
        t.print('(Everything here is readable without root anyway. Try `ls`.)', 'term-muted');
      },
      nmap: function () {
        t.print('Scanning is only cool with permission :)');
      },
    };
  };

  // Builds the terminal's DOM inside the mount element.
  ResumeTerminal.prototype.render = function () {
    var root = this.root;
    var inputId = this.id + '-input';
    var hintId = this.id + '-hint';

    root.textContent = '';

    // Toggle between the terminal and a plain, non-interactive view of the
    // same content (for screen readers, small screens, or just preference).
    var toolbar = el('p', 'term-toolbar');
    this.toggle = el('button', 'linkish', 'Switch to plain text view');
    this.toggle.type = 'button';
    toolbar.appendChild(this.toggle);

    this.term = el('div', 'term');
    this.plain = this.renderPlain();
    this.plain.hidden = true;

    this.screen = el('div', 'term-screen');

    this.output = el('div', 'term-output');
    this.output.setAttribute('role', 'log');
    this.output.setAttribute('aria-label', 'Terminal output');

    this.form = el('form', 'term-form');
    this.form.setAttribute('autocomplete', 'off');

    this.label = el('label', 'visually-hidden');
    this.label.htmlFor = inputId;

    this.promptEl = el('span', 'term-prompt');
    this.promptEl.setAttribute('aria-hidden', 'true');

    var entry = el('span', 'term-entry');
    var mirror = el('span', 'term-mirror');
    mirror.setAttribute('aria-hidden', 'true');
    this.before = el('span');
    this.cursor = el('span', 'term-cursor');
    this.after = el('span');
    mirror.append(this.before, this.cursor, this.after);

    var input = el('input', 'term-input');
    input.id = inputId;
    input.type = 'text';
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('enterkeyhint', 'enter');
    input.setAttribute('aria-describedby', hintId);
    this.input = input;

    var hint = el('p', 'visually-hidden',
      'Type help and press Enter for a list of commands. Up and Down arrows recall earlier commands, ' +
      'Tab completes names, Control L clears. On an empty line, Tab moves focus out of the terminal.');
    hint.id = hintId;
    this.hint = hint;

    entry.append(mirror, input);
    this.form.append(this.label, this.promptEl, entry);
    this.screen.append(this.output, this.form);
    this.term.append(this.screen, hint);
    root.append(toolbar, this.term, this.plain);

    this.updatePrompt();
    this.syncMirror();
    this.bindEvents();
  };

  ResumeTerminal.prototype.bindEvents = function () {
    var t = this;

    this.form.addEventListener('submit', function (e) {
      e.preventDefault();
      t.submit();
    });

    // Keep the drawn cursor in step with the real caret.
    var sync = function () { t.syncMirror(); };
    this.input.addEventListener('input', function () { t.syncMirror(true); });
    this.input.addEventListener('keydown', function (e) { t.onKeyDown(e); });
    this.input.addEventListener('keyup', sync);
    this.input.addEventListener('select', sync);
    this.input.addEventListener('focus', sync);
    document.addEventListener('selectionchange', function () {
      if (document.activeElement === t.input) t.syncMirror();
    });

    // Clicking anywhere in the terminal focuses the input — unless the
    // visitor is selecting text to copy or clicking a link.
    this.toggle.addEventListener('click', function () {
      var showPlain = t.plain.hidden;
      t.plain.hidden = !showPlain;
      t.term.hidden = showPlain;
      t.toggle.textContent = showPlain ? 'Switch to the terminal' : 'Switch to plain text view';
    });

    this.term.addEventListener('click', function (e) {
      if (e.target.closest('a, button')) return;
      var sel = window.getSelection();
      if (sel && String(sel).length) return;
      t.input.focus({ preventScroll: true });
    });
  };

  // ---------- plain view ----------

  // Renders the whole filesystem as ordinary HTML: a heading per directory,
  // a subheading per file, paragraphs/lists for the text, real links.
  ResumeTerminal.prototype.renderPlain = function () {
    var wrap = el('div', 'term-plain');

    (function renderDir(dir, path) {
      Object.keys(dir).forEach(function (name) {
        var node = dir[name];
        if (isDir(node)) {
          wrap.appendChild(el('h3', null, path + name + '/'));
          renderDir(node, path + name + '/');
        } else if (isLink(node)) {
          var p = el('p');
          if (node.link) {
            var a = el('a', null, node.label || name);
            a.href = node.link;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            p.appendChild(a);
          } else {
            p.textContent = (node.label || name) + ' — coming soon';
          }
          wrap.appendChild(p);
        } else {
          wrap.appendChild(el('h4', null, name));
          appendTextBlocks(wrap, node);
        }
      });
    })(this.data.home, '');

    return wrap;
  };

  // Lines starting with "- " become a list; other lines become paragraphs.
  function appendTextBlocks(parent, text) {
    var list = null;
    text.split('\n').forEach(function (line) {
      if (/^- /.test(line)) {
        if (!list) list = parent.appendChild(el('ul'));
        list.appendChild(appendRich(el('li'), line.slice(2)));
      } else {
        list = null;
        parent.appendChild(appendRich(el('p'), line));
      }
    });
  }

  // ---------- keyboard ----------

  ResumeTerminal.prototype.onKeyDown = function (e) {
    var key = e.key;
    var plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    var ctrlOnly = e.ctrlKey && !e.altKey && !e.metaKey;

    if (ctrlOnly && (key === 'l' || key === 'L')) {
      e.preventDefault();
      this.clear();
    } else if (ctrlOnly && (key === 'c' || key === 'C')) {
      // Like a shell's interrupt, but only with nothing selected, so Ctrl+C
      // still copies selected text.
      if (this.input.selectionStart !== this.input.selectionEnd || String(window.getSelection())) return;
      e.preventDefault();
      this.startBlock(this.input.value + '^C');
      this.histIndex = this.history.length;
      this.setInput('');
      this.scrollToBottom();
    } else if (plain && key === 'ArrowUp') {
      e.preventDefault();
      this.historyStep(-1);
    } else if (plain && key === 'ArrowDown') {
      e.preventDefault();
      this.historyStep(1);
    } else if (plain && !e.shiftKey && key === 'Tab') {
      // Empty line: let Tab move focus on, so keyboard users aren't trapped.
      if (!this.input.value.trim()) return;
      e.preventDefault();
      this.complete();
    } else if (key === 'PageUp' || key === 'PageDown') {
      e.preventDefault();
      this.screen.scrollTop += (key === 'PageUp' ? -0.9 : 0.9) * this.screen.clientHeight;
    }
  };

  ResumeTerminal.prototype.setInput = function (value) {
    this.input.value = value;
    this.input.setSelectionRange(value.length, value.length);
    this.syncMirror(true);
  };

  ResumeTerminal.prototype.historyStep = function (dir) {
    if (!this.history.length) return;
    if (this.histIndex === this.history.length) this.draft = this.input.value;
    var next = Math.min(Math.max(this.histIndex + dir, 0), this.history.length);
    if (next === this.histIndex) return;
    this.histIndex = next;
    this.setInput(next === this.history.length ? this.draft : this.history[next]);
  };

  // Tab completion: the first word completes to a command name, later words
  // to directory/file names (relative paths like ../skills/ work too).
  ResumeTerminal.prototype.complete = function () {
    var value = this.input.value;
    if (this.input.selectionStart !== value.length) return; // only at end of line

    var token = value.slice(value.search(/\S*$/));
    var head = value.slice(0, value.length - token.length);
    var isFirstWord = !head.trim();
    var prefix = '';
    var partial = token;
    var candidates; // [{ name, dir }]

    if (isFirstWord) {
      candidates = Object.keys(this.commands)
        .filter(function (name) { return name.indexOf(token.toLowerCase()) === 0; })
        .map(function (name) { return { name: name, dir: false }; });
    } else {
      var slash = token.lastIndexOf('/');
      prefix = token.slice(0, slash + 1);
      partial = token.slice(slash + 1);
      var r = this.resolve(prefix || '.');
      if (!r || !isDir(r.node)) return;
      var dirsOnly = head.trim().split(/\s+/)[0].toLowerCase() === 'cd';
      candidates = Object.keys(r.node)
        .filter(function (name) { return name.indexOf(partial) === 0; })
        .map(function (name) { return { name: name, dir: isDir(r.node[name]) }; })
        .filter(function (c) { return c.dir || !dirsOnly; });
    }

    if (!candidates.length) return;
    if (candidates.length === 1) {
      var only = candidates[0];
      this.setInput(head + prefix + only.name + (only.dir ? '/' : ' '));
      return;
    }

    // Several matches: extend to their common prefix, or list them (like
    // pressing Tab twice in bash) when there's nothing more to add.
    var common = candidates.reduce(function (acc, c) {
      var i = 0;
      while (i < acc.length && acc.charAt(i) === c.name.charAt(i)) i++;
      return acc.slice(0, i);
    }, candidates[0].name);
    if (common.length > partial.length) {
      this.setInput(head + prefix + common);
      return;
    }
    this.startBlock(value);
    var list = el('div', 'term-ls');
    candidates.forEach(function (c) {
      list.appendChild(el('span', c.dir ? 'term-dir' : 'term-file', c.name + (c.dir ? '/' : '')));
    });
    this.write(list);
    this.scrollToBottom();
  };

  // ---------- prompt & cursor ----------

  ResumeTerminal.prototype.displayPath = function (segs) {
    return '~' + (segs || this.cwd).map(function (s) { return '/' + s; }).join('');
  };

  // Builds "jaska@itsjaskaran:~/path$ " as styled spans.
  ResumeTerminal.prototype.promptFragment = function (segs) {
    var frag = document.createDocumentFragment();
    frag.append(
      el('span', 'term-user', this.data.user + '@' + this.data.host),
      ':',
      el('span', 'term-path', this.displayPath(segs)),
      '$ '
    );
    return frag;
  };

  ResumeTerminal.prototype.updatePrompt = function () {
    this.promptEl.textContent = '';
    this.promptEl.appendChild(this.promptFragment());
    this.label.textContent = 'Terminal command, in ' + this.displayPath();
  };

  ResumeTerminal.prototype.syncMirror = function (typed) {
    var v = this.input.value;
    var pos = this.input.selectionStart == null ? v.length : this.input.selectionStart;
    var under = v.charAt(pos);
    this.before.textContent = v.slice(0, pos);
    this.cursor.textContent = !under || under === ' ' ? ' ' : under;
    this.after.textContent = v.slice(pos + 1);
    if (typed) {
      // Restart the blink so the cursor stays solid while typing.
      this.cursor.style.animation = 'none';
      void this.cursor.offsetWidth;
      this.cursor.style.animation = '';
    }
  };

  // ---------- output ----------

  // Starts a new output block, echoing the command line that produced it.
  ResumeTerminal.prototype.startBlock = function (commandLine) {
    var block = el('div', 'term-block');
    if (commandLine != null) {
      var echo = el('div', 'term-echo');
      echo.appendChild(this.promptFragment());
      echo.appendChild(document.createTextNode(commandLine));
      block.appendChild(echo);
    }
    this.output.appendChild(block);
    this.block = block;
    while (this.output.children.length > MAX_BLOCKS) {
      this.output.removeChild(this.output.firstChild);
    }
    return block;
  };

  ResumeTerminal.prototype.write = function (node) {
    (this.block || this.startBlock()).appendChild(node);
    return node;
  };

  ResumeTerminal.prototype.print = function (text, className) {
    return this.write(appendRich(el('div', 'term-out' + (className ? ' ' + className : '')), text));
  };

  ResumeTerminal.prototype.error = function (text) {
    return this.print(text, 'term-err');
  };

  ResumeTerminal.prototype.scrollToBottom = function () {
    this.screen.scrollTop = this.screen.scrollHeight;
  };

  ResumeTerminal.prototype.clear = function () {
    this.output.textContent = '';
    this.block = null;
  };

  ResumeTerminal.prototype.banner = function () {
    this.startBlock(null);
    this.print(this.data.user + '@' + this.data.host + ' — an interactive resume. Nothing real runs here; it\'s all just me.', 'term-banner');
    this.print('Type `help` to see the commands, or `ls` to start exploring.');
  };

  // ---------- running commands ----------

  ResumeTerminal.prototype.submit = function () {
    var line = this.input.value;
    if (line.trim() && line !== this.history[this.history.length - 1]) this.history.push(line);
    this.histIndex = this.history.length;
    this.draft = '';
    this.setInput('');
    this.run(line);
    this.scrollToBottom();
  };

  ResumeTerminal.prototype.run = function (line) {
    this.startBlock(line);
    var words = line.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return; // empty line: just a fresh prompt

    // Commands are matched case-insensitively so a mobile keyboard's
    // auto-capitalised "Ls" still works.
    var name = words[0].toLowerCase();
    if (has(this.eggs, name)) return this.eggs[name](words.slice(1));
    var cmd = has(this.commands, name) ? this.commands[name] : null;
    if (!cmd) {
      this.error('command not found: ' + words[0]);
      this.print('Try `help` to see what\'s available.', 'term-muted');
      return;
    }
    cmd.run(words.slice(1));
  };

  // Resolves a path typed by the visitor ("about", "../skills", "~/certs",
  // "/home/jaska/contact/contact.txt") to { node, segs }, or null.
  ResumeTerminal.prototype.resolve = function (path) {
    var homeAbs = '/home/' + this.data.user;
    var segs;
    if (path === '~' || path.indexOf('~/') === 0) {
      segs = [];
      path = path.slice(1);
    } else if (path.charAt(0) === '/') {
      if (path !== homeAbs && path.indexOf(homeAbs + '/') !== 0) return null;
      segs = [];
      path = path.slice(homeAbs.length);
    } else {
      segs = this.cwd.slice();
    }

    path.split('/').forEach(function (part) {
      if (!part || part === '.') return;
      if (part === '..') segs.pop(); // ~ is the top: ".." there stays put
      else segs.push(part);
    });

    var node = this.data.home;
    for (var i = 0; i < segs.length; i++) {
      if (!isDir(node) || !has(node, segs[i])) return null;
      node = node[segs[i]];
    }
    return { node: node, segs: segs };
  };

  // ---------- commands ----------

  ResumeTerminal.prototype.help = function () {
    var grid = el('div', 'term-help');
    var cmds = this.commands;
    Object.keys(cmds).forEach(function (name) {
      var usage = el('span', 'term-help-cmd');
      usage.appendChild(el('code', 'term-cmd', name));
      if (cmds[name].args) usage.appendChild(document.createTextNode(' ' + cmds[name].args));
      grid.append(usage, el('span', null, cmds[name].desc));
    });
    this.write(grid);
    this.print('Keys: ↑/↓ history · Tab completes · Ctrl+L clears · Tab on an empty line leaves the terminal', 'term-muted');
  };

  ResumeTerminal.prototype.listing = function (dir) {
    var list = el('div', 'term-ls');
    Object.keys(dir).forEach(function (name) {
      list.appendChild(isDir(dir[name])
        ? el('span', 'term-dir', name + '/')
        : el('span', 'term-file', name));
    });
    return list;
  };

  ResumeTerminal.prototype.ls = function (args) {
    var t = this;
    var targets = args.filter(function (a) { return a.charAt(0) !== '-'; }); // ignore -la etc.
    if (!targets.length) targets = ['.'];
    targets.forEach(function (target) {
      var r = t.resolve(target);
      if (!r) return t.error('ls: cannot access \'' + target + '\': No such file or directory');
      if (!isDir(r.node)) return t.print(target);
      if (targets.length > 1) t.print(target + ':');
      t.write(t.listing(r.node));
    });
  };

  ResumeTerminal.prototype.cd = function (args) {
    var target = args[0];
    if (!target || target === '~') {
      this.cwd = [];
    } else {
      var r = this.resolve(target);
      if (!r) return this.error('cd: ' + target + ': No such file or directory');
      if (!isDir(r.node)) return this.error('cd: ' + target + ': Not a directory');
      this.cwd = r.segs;
    }
    this.updatePrompt();
  };

  ResumeTerminal.prototype.pwd = function () {
    this.print('/home/' + this.data.user + this.cwd.map(function (s) { return '/' + s; }).join(''));
  };

  ResumeTerminal.prototype.cat = function (args) {
    var t = this;
    if (!args.length) return this.error('cat: missing file operand — try `cat about/whoami.txt`');
    args.forEach(function (target) {
      var r = t.resolve(target);
      if (!r) return t.error('cat: ' + target + ': No such file or directory');
      if (isDir(r.node)) return t.error('cat: ' + target + ': Is a directory — try `ls ' + target + '`');
      if (isLink(r.node)) return t.print(r.node.text || r.node.link || '(no link set yet)', 'term-file-body');
      t.print(r.node, 'term-file-body');
    });
  };

  ResumeTerminal.prototype.tree = function (args) {
    var target = args[0] || '.';
    var r = this.resolve(target);
    if (!r) return this.error('tree: ' + target + ': No such file or directory');
    if (!isDir(r.node)) return this.print(target);

    var out = el('div', 'term-tree');
    var counts = { dirs: 0, files: 0 };
    out.appendChild(el('div', 'term-dir', this.displayPath(r.segs)));

    (function walk(dir, prefix) {
      var names = Object.keys(dir);
      names.forEach(function (name, i) {
        var lastChild = i === names.length - 1;
        var line = el('div', null, prefix + (lastChild ? '└── ' : '├── '));
        var node = dir[name];
        if (isDir(node)) {
          counts.dirs++;
          line.appendChild(el('span', 'term-dir', name));
          out.appendChild(line);
          walk(node, prefix + (lastChild ? '    ' : '│   '));
        } else {
          counts.files++;
          line.appendChild(el('span', 'term-file', name));
          out.appendChild(line);
        }
      });
    })(r.node, '');

    this.write(out);
    this.print('\n' + counts.dirs + ' directories, ' + counts.files + ' files', 'term-muted');
  };

  ResumeTerminal.prototype.open = function (args) {
    var target = args[0];
    if (!target) return this.error('open: missing file operand — try `open resume.pdf` in ~/contact');
    var r = this.resolve(target);
    if (!r) return this.error('open: ' + target + ': No such file or directory');
    if (isDir(r.node)) return this.error('open: ' + target + ': Is a directory — try `cd ' + target + '`');
    if (!isLink(r.node)) return this.error('open: ' + target + ': not a link — try `cat ' + target + '`');
    if (!r.node.link) return this.print(target + ' isn\'t linked up yet — check back soon.', 'term-muted');

    // Runs inside the Enter keypress, so pop-up blockers allow it. The link
    // is printed too, in case the new tab is blocked anyway.
    window.open(r.node.link, '_blank', 'noopener,noreferrer');
    var line = el('div', 'term-out', 'Opening ');
    var a = el('a', null, r.node.link);
    a.href = r.node.link;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    line.append(a, ' in a new tab…');
    this.write(line);
  };

  // ---------- mount ----------

  function mountAll() {
    var data = window.RESUME_TERMINAL;
    if (!data) return;
    Array.prototype.forEach.call(document.querySelectorAll('[data-resume-terminal]'), function (node) {
      node.resumeTerminal = new ResumeTerminal(node, data);
    });
  }

  window.ResumeTerminal = ResumeTerminal;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountAll);
  } else {
    mountAll();
  }
})();
