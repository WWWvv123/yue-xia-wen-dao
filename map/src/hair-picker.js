// 发型选择面板：发型与发色分开选；即时同步地图小人和对话半身像；选择由 Appearance 写入 localStorage(yxwd.appearance)
export function createHairPicker(appearance, { canOpen = () => true } = {}) {
  const $ = (id) => document.getElementById(id);
  const A = appearance;
  const hp = {
    isOpen: () => $('hairpicker').style.display === 'block',
    open() { if (!canOpen()) return; $('hairpicker').style.display = 'block'; hp.render(); },
    close() { $('hairpicker').style.display = 'none'; },
    toggle() { hp.isOpen() ? hp.close() : hp.open(); },
    render() {
      const st = A.state;
      const bust = $('hp-bust').getContext('2d'); bust.clearRect(0, 0, 256, 256); bust.drawImage(A.bustCanvas(), 0, 0);
      const wx = $('hp-walk').getContext('2d'); wx.clearRect(0, 0, 64, 80); wx.drawImage(A.chibiFrame(null, null, 0, 0), 0, 0);
      const sl = $('hp-styles'); sl.innerHTML = '';
      for (const s of A.styles) {
        const b = document.createElement('button'); b.className = 'hp-style' + (st.hairStyle === s.id ? ' on' : ''); b.dataset.style = s.id; b.title = s.desc; b.setAttribute('aria-label', s.name);
        const c = document.createElement('canvas'); c.width = 256; c.height = 256; c.getContext('2d').drawImage(A.bustCanvas(s.id), 0, 0); b.appendChild(c);
        b.appendChild(document.createTextNode(s.name)); b.onclick = () => { A.set({ hairStyle: s.id }); hp.render(); }; sl.appendChild(b);
      }
      const cl = $('hp-colors'); cl.innerHTML = '';
      for (const g of Object.keys(A.d.colorGroups)) {
        const h = document.createElement('div'); h.className = 'hp-grp'; h.textContent = A.d.colorGroups[g]; cl.appendChild(h);
        for (const c of A.colors.filter((x) => x.group === g)) {
          const b = document.createElement('button'); b.className = 'hp-sw' + (st.hairColor === c.id ? ' on' : ''); b.dataset.color = c.id; b.style.background = c.hex; b.title = c.name; b.setAttribute('aria-label', c.name);
          b.onclick = () => { A.set({ hairColor: c.id }); hp.render(); }; cl.appendChild(b);
        }
      }
      const tl = $('hp-tips'); tl.innerHTML = '';
      for (const t of [{ id: '', name: '无', hex: null }, ...(A.d.tips || [])]) {
        const b = document.createElement('button'); b.className = 'hp-tip' + ((st.hairTips || '') === t.id ? ' on' : ''); b.dataset.tips = t.id; b.title = t.desc || t.name; b.setAttribute('aria-label', t.name);
        if (t.hex) { const i = document.createElement('i'); i.style.background = t.hex; b.appendChild(i); } b.appendChild(document.createTextNode(t.name));
        b.onclick = () => { A.set({ hairTips: t.id }); hp.render(); }; tl.appendChild(b);
      }
      $('hp-note').textContent = `当前：${A.style(st.hairStyle).name} · ${A.color(st.hairColor).name}${st.hairTips ? ' · ' + A.tipsOpt(st.hairTips).name : ''}。发型、发色、发梢分开选；后发在身体后面、前发在脸上面；已保存（yxwd.appearance）。`;
    },
  };
  $('hp-close').onclick = () => hp.close();
  return hp;
}
