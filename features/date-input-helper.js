(() => {
  const DEFAULT_DATE_FORMAT = 'D-M-YYYY';
  const DATE_FORMAT_KEY = 'mgx:dateInputHelperFormat';
  const TOKEN_PATTERN = /YYYY|YY|MM|M|DD|D/g;

  let DATE_FORMAT = DEFAULT_DATE_FORMAT;

  const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const compileFormat = (format) => {
    let pattern = '';
    let lastIndex = 0;
    const tokens = [];
    let match;
    TOKEN_PATTERN.lastIndex = 0;

    while ((match = TOKEN_PATTERN.exec(format)) !== null) {
      const token = match[0];
      pattern += escapeRegExp(format.slice(lastIndex, match.index));

      if (token === 'YYYY') pattern += '(\\d{4})';
      else if (token === 'YY') pattern += '(\\d{2})';
      else if (token === 'DD' || token === 'MM') pattern += '(\\d{2})';
      else pattern += '(\\d{1,2})';

      tokens.push(token);
      lastIndex = match.index + token.length;
    }

    pattern += escapeRegExp(format.slice(lastIndex));
    return { regex: new RegExp(`^${pattern}$`), tokens };
  };

  let FORMAT = compileFormat(DATE_FORMAT);

  const normalizeFormat = (value) => value.trim().toUpperCase();

  const validateFormat = (value) => {
    const format = normalizeFormat(value);
    if (!format) return 'Enter a date format.';

    const tokens = format.match(/YYYY|YY|MM|M|DD|D/g) || [];
    const dayTokens = tokens.filter((token) => token === 'D' || token === 'DD').length;
    const monthTokens = tokens.filter((token) => token === 'M' || token === 'MM').length;
    const yearTokens = tokens.filter((token) => token === 'YY' || token === 'YYYY').length;

    if (dayTokens !== 1) return 'Use exactly one day token: D or DD.';
    if (monthTokens !== 1) return 'Use exactly one month token: M or MM.';
    if (yearTokens !== 1) return 'Use exactly one year token: YY or YYYY.';

    const literal = format.replace(/YYYY|YY|MM|M|DD|D/g, '');
    if (/[0-9]/.test(literal)) return 'Use tokens instead of literal numbers.';
    const unknown = literal.match(/[A-Z]/);
    if (unknown) return `Unknown token "${unknown[0]}".`;

    return '';
  };

  const readSavedFormat = () => {
    try {
      const saved = normalizeFormat(localStorage.getItem(DATE_FORMAT_KEY) || '');
      return saved && !validateFormat(saved) ? saved : DEFAULT_DATE_FORMAT;
    } catch {
      return DEFAULT_DATE_FORMAT;
    }
  };

  const applyFormat = (format) => {
    DATE_FORMAT = normalizeFormat(format);
    FORMAT = compileFormat(DATE_FORMAT);
  };

  const pad2 = (value) => String(value).padStart(2, '0');

  const parseDate = (value, compiled = FORMAT) => {
    const match = compiled.regex.exec(value.trim());
    if (!match) return null;

    let day = 0;
    let month = 0;
    let year = 0;

    compiled.tokens.forEach((token, index) => {
      const number = parseInt(match[index + 1], 10);
      if (token === 'D' || token === 'DD') day = number;
      else if (token === 'M' || token === 'MM') month = number;
      else if (token === 'YY') year = 2000 + number;
      else if (token === 'YYYY') year = number;
    });

    if (!day || !month || !year) return null;

    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }

    date.setHours(0, 0, 0, 0);
    return date;
  };

  const formatDate = (date, format = DATE_FORMAT) => {
    const values = {
      YYYY: String(date.getFullYear()).padStart(4, '0'),
      YY: pad2(date.getFullYear() % 100),
      MM: pad2(date.getMonth() + 1),
      M: String(date.getMonth() + 1),
      DD: pad2(date.getDate()),
      D: String(date.getDate()),
    };

    return format.replace(TOKEN_PATTERN, (token) => values[token]);
  };

  const today = () => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  };

  const addDays = (date, days) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

  const getDatePickerVm = (input) => {
    const root = input.closest('.mx-datepicker');
    if (!root) return null;

    const candidates = [
      root.__vue__,
      root.__vueParentComponent?.proxy,
      root.__vueParentComponent,
    ];

    for (const vm of candidates) {
      if (!vm) continue;
      if (typeof vm.formatDate === 'function') return vm;
      const child = (vm.$children || []).find((item) => typeof item.formatDate === 'function');
      if (child) return child;
    }

    return null;
  };

  const splitDigitSegments = (text) => {
    const segments = [];
    const regex = /\d+/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
      segments.push({ text: match[0], start: match.index, end: match.index + match[0].length });
    }
    return segments;
  };

  const probeViaPage = (input) => {
    const root = input.closest('.mx-datepicker');
    if (!root) return null;
    delete root.dataset.mgxDateFormatDetected;
    delete root.dataset.mgxDateFormatProbed;
    input.dispatchEvent(new CustomEvent('mgx:date-format-probe', { bubbles: true }));
    const detected = root.dataset.mgxDateFormatDetected || '';
    return detected || null;
  };

  const detectDateFormat = (input) => {
    const pageDetected = probeViaPage(input);
    if (pageDetected && !validateFormat(pageDetected)) return pageDetected;

    const vm = getDatePickerVm(input);
    if (!vm || typeof vm.formatDate !== 'function') return null;

    let samples;
    try {
      samples = [
        vm.formatDate(new Date(2001, 2, 27)),
        vm.formatDate(new Date(2001, 2, 4)),
        vm.formatDate(new Date(2005, 2, 27)),
      ];
    } catch {
      return null;
    }

    if (samples.some((value) => typeof value !== 'string')) return null;

    const [first, second, third] = samples.map(splitDigitSegments);
    if (first.length !== 3 || second.length !== 3 || third.length !== 3) return null;

    const indices = [0, 1, 2];
    const yearIndex = indices.find((index) => first[index].text !== third[index].text);
    const dayIndex = indices.find((index) => first[index].text !== second[index].text);
    if (yearIndex === undefined || dayIndex === undefined || yearIndex === dayIndex) return null;

    const monthIndex = indices.find((index) => index !== yearIndex && index !== dayIndex);
    if (monthIndex === undefined) return null;

    const tokens = [];
    tokens[yearIndex] = first[yearIndex].text.length === 4 ? 'YYYY' : 'YY';
    tokens[dayIndex] = second[dayIndex].text.length === 2 ? 'DD' : 'D';
    tokens[monthIndex] = first[monthIndex].text.length === 2 ? 'MM' : 'M';

    let format = samples[0];
    for (let index = first.length - 1; index >= 0; index -= 1) {
      format = format.slice(0, first[index].start) + tokens[index] + format.slice(first[index].end);
    }

    if (validateFormat(format)) return null;

    const compiled = compileFormat(format);
    if (formatDate(new Date(2001, 2, 27), format) !== samples[0]) return null;

    const parsed = parseDate(samples[0], compiled);
    if (
      !parsed ||
      parsed.getFullYear() !== 2001 ||
      parsed.getMonth() !== 2 ||
      parsed.getDate() !== 27
    ) {
      return null;
    }

    return format;
  };

  let formatResolved = false;

  const ensureFormat = (input) => {
    if (formatResolved) return;
    const detected = detectDateFormat(input);
    if (!detected) return;
    applyFormat(detected);
    formatResolved = true;
    try {
      localStorage.setItem(DATE_FORMAT_KEY, DATE_FORMAT);
    } catch {
      // ignore storage failures
    }
  };

  const setNativeValue = (input, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) setter.call(input, value);
    else input.value = value;
  };

  let suppressFocusTarget = null;

  const handleFocusCapture = (event) => {
    if (event.target !== suppressFocusTarget) return;
    suppressFocusTarget = null;
    event.stopPropagation();
  };

  const isDateInput = (target) => {
    if (!(target instanceof HTMLInputElement)) return false;
    if (!target.matches('input.mx-input')) return false;
    if (!target.closest('.mx-datepicker')) return false;
    return !target.disabled && !target.readOnly;
  };

  const applyDate = (input, date) => {
    const wasOpen = Boolean(document.querySelector('.mx-datepicker-popup'));

    setNativeValue(input, formatDate(date));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    if (wasOpen) {
      if (document.activeElement === input) {
        input.dispatchEvent(new FocusEvent('focus'));
      } else {
        input.focus();
      }
    } else if (document.activeElement !== input) {
      suppressFocusTarget = input;
      input.focus();
    }
  };

  const handleKeyDown = (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (!isDateInput(event.target)) return;

    const input = event.target;
    const key = event.key;
    if (key !== 'ArrowDown' && key !== 'ArrowLeft' && key !== 'ArrowRight') return;

    ensureFormat(input);
    event.preventDefault();

    const base = parseDate(input.value) || today();
    if (key === 'ArrowDown') applyDate(input, today());
    else if (key === 'ArrowLeft') applyDate(input, addDays(base, -1));
    else applyDate(input, addDays(base, 1));
  };

  (window.MGX_FEATURES = window.MGX_FEATURES || []).push({
    id: 'dateInputHelper',
    name: 'Date input helper',
    desc: 'Detects your date format automatically. While a date field is focused: Down sets today, Left sets the previous day, and Right sets the next day.',
    featureScope: 'localStorageCheckbox',
    enable() {
      formatResolved = false;
      applyFormat(readSavedFormat());
      document.addEventListener('keydown', handleKeyDown, true);
      document.addEventListener('focus', handleFocusCapture, true);
    },
    disable() {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('focus', handleFocusCapture, true);
      suppressFocusTarget = null;
      formatResolved = false;
    },
  });
})();
