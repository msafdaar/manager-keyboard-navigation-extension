(() => {
  const describeVm = (vm) => {
    if (!vm) return null;
    return {
      name: vm.$options?.name,
      hasFormatDate: typeof vm.formatDate,
      hasStringify: typeof vm.stringify,
      innerFormat: vm.innerFormat,
      format: vm.format,
    };
  };

  const collectCandidates = (root) => {
    const out = [];
    const push = (vm) => {
      if (vm && !out.includes(vm)) out.push(vm);
    };

    push(root.__vue__);
    push(root.__vueParentComponent?.proxy);
    push(root.__vueParentComponent);

    for (const base of [root.__vue__, root.__vueParentComponent?.proxy, root.__vueParentComponent]) {
      if (!base) continue;
      if (Array.isArray(base.$children)) {
        for (const child of base.$children) push(child);
      }
      let parent = base.$parent;
      let depth = 0;
      while (parent && depth < 5) {
        push(parent);
        depth += 1;
        parent = parent.$parent;
      }
    }

    return out;
  };

  const getDatePickerVm = (root) => {
    const candidates = collectCandidates(root);
    const isDatePicker = (vm) =>
      vm &&
      (vm.$options?.name === 'DatePicker' ||
        (typeof vm.formatDate === 'function' && (vm.innerFormat || vm.format)));

    let chosen = candidates.find((vm) => isDatePicker(vm) && typeof vm.formatDate === 'function');
    if (!chosen) chosen = candidates.find((vm) => typeof vm.formatDate === 'function');
    return chosen || null;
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

  const validateFormat = (format) => {
    const TOKEN_PATTERN = /YYYY|YY|MM|M|DD|D/g;
    const allowed = ['YYYY', 'YY', 'MM', 'M', 'DD', 'D'];
    const matches = format.match(TOKEN_PATTERN) || [];
    const counts = { year: 0, month: 0, day: 0 };
    for (const token of matches) {
      if (!allowed.includes(token)) return 'unsupported';
      if (token.startsWith('Y')) counts.year += 1;
      if (token.startsWith('M')) counts.month += 1;
      if (token.startsWith('D')) counts.day += 1;
    }
    if (counts.year !== 1 || counts.month !== 1 || counts.day !== 1) return 'count';
    let stripped = format;
    for (const token of matches) stripped = stripped.replace(token, '');
    if (/\d/.test(stripped)) return 'digit';
    return '';
  };

  const detect = (root) => {
    const vm = getDatePickerVm(root);
    if (!vm || typeof vm.formatDate !== 'function') return '';

    const fmt = vm.innerFormat || vm.format;
    const probeDate = (d) => {
      try {
        return vm.formatDate(d);
      } catch {
        // fall through
      }
      try {
        return vm.formatDate(d, fmt);
      } catch {
        // fall through
      }
      if (typeof vm.stringify === 'function') {
        try {
          return vm.stringify(d);
        } catch {
          // fall through
        }
      }
      return null;
    };

    const s1 = probeDate(new Date(2001, 2, 27));
    const s2 = probeDate(new Date(2001, 2, 4));
    const s3 = probeDate(new Date(2005, 2, 27));
    if ([s1, s2, s3].some((v) => typeof v !== 'string')) return '';

    const [first, second, third] = [s1, s2, s3].map(splitDigitSegments);
    if (first.length !== 3 || second.length !== 3 || third.length !== 3) return '';

    const indices = [0, 1, 2];
    const yearIndex = indices.find((index) => first[index].text !== third[index].text);
    const dayIndex = indices.find((index) => first[index].text !== second[index].text);
    if (yearIndex === undefined || dayIndex === undefined || yearIndex === dayIndex) return '';
    const monthIndex = indices.find((index) => index !== yearIndex && index !== dayIndex);

    const tokens = [];
    tokens[yearIndex] = first[yearIndex].text.length === 4 ? 'YYYY' : 'YY';
    tokens[dayIndex] = second[dayIndex].text.length === 2 ? 'DD' : 'D';
    tokens[monthIndex] = first[monthIndex].text.length === 2 ? 'MM' : 'M';

    let format = s1;
    for (let index = first.length - 1; index >= 0; index -= 1) {
      format = format.slice(0, first[index].start) + tokens[index] + format.slice(first[index].end);
    }

    if (validateFormat(format)) return '';
    return format;
  };

  document.addEventListener('mgx:date-format-probe', (event) => {
    const target = event.target;
    const root = target && target.closest ? target.closest('.mx-datepicker') : null;
    if (!root) return;
    try {
      const format = detect(root);
      root.dataset.mgxDateFormatDetected = format || '';
      root.dataset.mgxDateFormatProbed = '1';
    } catch {
      root.dataset.mgxDateFormatDetected = '';
      root.dataset.mgxDateFormatProbed = '1';
    }
  }, true);
})();
