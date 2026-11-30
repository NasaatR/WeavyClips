(() => {
  const copy={
    en:{
      title:'Weavy Clips Help',intro:'Save once. Reuse on your Weavy canvas.',back:'Settings',languageLabel:'Language',automatic:'Automatic',
      startTitle:'Get started',start:'Open app.weavy.ai and select what you want to save. Click 💾 on the dock. Your clip appears as a pinned button. Click a clip to paste it using your selected paste method. Open Settings with ⚙️ or the extension icon. All settings sections are open on one scrollable page. Use the top navigation or arrow keys to scroll to a section. A full tab opens by default; change Backup → Open settings in to choose the Chrome side panel.',
      searchTitle:'Find and organize',search:'Press Alt+K for quick search (or press Alt+K again to close): filter by All, Pinned, Text, JSON, Images or Group, use Alt+1…5 to switch filters, Alt+G to cycle groups, Alt+P to pin/unpin, Alt+I to inspect, Alt+Backspace to delete, ↑ / ↓ (PageUp/PageDown) to navigate, and Enter to paste (Shift+Enter to copy on Weavy). Escape closes search.\nThe on-page Library and Clips Manager both support type and Group filters. Clips Manager also supports sorting by Custom order, Recently updated, Most used or Name. Click a name to rename it; Enter saves and Escape cancels. Use 🔍 to inspect or edit text/JSON payloads and duplicate clips, 🏷️ to edit the group with autocomplete, or ↑ / ↓ (Alt+Arrows) and drag to reorder in Custom order. Deleting a clip offers a short Undo action.',
      appearanceTitle:'Make it yours',appearance:'Appearance changes the dock. Settings Page changes the settings background, sections and dot pattern. Choose Default, Glass, Solid or Compact, or open Manage my presets to save your own preset.\nDouble-click any slider to reset it to its default, or type an exact value (including values beyond the slider rail) in the paired numeric box. Click any color swatch to open the themed color picker, or edit HEX/RGB/HSL (including CSS4 space-separated syntax) directly. Use Copy appearance / Paste settings to inspect exact pre-flight changes, apply live or promote presets as local defaults.\nBlur is visible through a partly transparent background. At 100% opacity the background hides the blur. Set shadow strength or outline thickness to zero to remove them completely.',
      backupTitle:'Keep a backup',backup:'In Settings → Backup (the first section), use Export JSON to save your clips, history, settings and custom presets, or Copy / Paste settings snapshots without exporting clip data. Import JSON adds clips whose IDs are not already in your library. Invalid backups are rejected before adding clips. The import file limit is 64 MB.\nLibrary has separate 📥 Import and 📤 Export buttons in its header. Apply bundled defaults restores the settings supplied with this build and adds missing starter clips. Data stays in this browser profile. GitHub does not synchronize your clips. Backups contain your actual content, so keep them private.',
      updateTitle:'Update safely',update:'Export a backup first. Download the latest ZIP from GitHub, unpack it separately, then copy the new files into the same folder Chrome already uses. Do not remove the extension. Click Reload in chrome://extensions, refresh all Weavy tabs and reopen Settings.\nGitHub installs do not update automatically.',
      troubleTitle:'If something goes wrong',trouble:'A failed clip save keeps its pending edits in the open page. Use Retry when offered; keep that page open until the save succeeds. For failed settings saves, change a setting to retry.\nIf paste does not work, check Clipboard & Paste, try Copy only and paste manually. Export a backup before troubleshooting. Diagnostics can be copied when reporting a problem.',
      offline:'This guide is bundled with the extension and works offline.'
    },
    ru:{
      title:'Справка Weavy Clips',intro:'Сохраните один раз. Используйте снова на холсте Weavy.',back:'Настройки',languageLabel:'Язык',automatic:'Автоматически',
      startTitle:'Начало работы',start:'Откройте app.weavy.ai и выделите то, что хотите сохранить. Нажмите 💾 на доке. Клип появится в виде закреплённой кнопки. Нажмите клип для вставки выбранным способом. Настройки открываются через ⚙️ или значок расширения в новой вкладке. Все разделы раскрыты на общей странице. Верхняя навигация и стрелки прокручивают к нужному разделу. В Backup → Open settings in можно выбрать боковую панель Chrome.',
      searchTitle:'Поиск и организация',search:'Alt+K открывает и повторно закрывает быстрый поиск: фильтруйте по All, Pinned, Text, JSON, Images и группам, используйте Alt+1…5 для переключения фильтров, Alt+G для смены группы, Alt+P для закрепления, Alt+I для инспектора, Alt+Backspace для удаления, ↑ / ↓ (PageUp/PageDown) для выбора и Enter для вставки (Shift+Enter копирует на Weavy). Escape закрывает поиск.\nНа странице Weavy в Library и в Clips Manager доступны фильтры по типу и группе. В Clips Manager также есть сортировка (Custom order, Recently updated, Most used, Name). Нажмите имя для переименования: Enter сохраняет, Escape отменяет. Кнопка 🔍 открывает просмотр, редактирование текста/JSON и дублирование клипа, 🏷️ редактирует группу с автоподсказкой, а ↑ / ↓ (Alt+стрелки) и перетаскивание меняют порядок в режиме Custom order. После удаления доступна кратковременная отмена Undo.',
      appearanceTitle:'Оформление',appearance:'Appearance меняет док. Settings Page меняет фон настроек, разделы и точечный паттерн. Выберите Default, Glass, Solid или Compact либо откройте Manage my presets, чтобы сохранить свой пресет.\nДвойной клик по любому ползунку сбрасывает параметр к значению по умолчанию, а поле рядом принимает точные числа (включая значения за пределами шкалы). Нажмите на цветовой квадрат для палитры в теме интерфейса или введите HEX/RGB/HSL вручную. Кнопки Copy / Paste settings показывают точный diff изменений перед применением и позволяют назначать локальные дефолты.\nBlur виден сквозь частично прозрачный фон. При непрозрачности 100% фон закрывает размытие. Нулевая сила тени или толщина обводки полностью отключают соответствующий эффект.',
      backupTitle:'Резервная копия',backup:'В первом разделе Settings → Backup нажмите Export JSON для сохранения клипов, истории, настроек и своих пресетов либо используйте Copy / Paste settings для переноса только настроек. Import JSON добавляет клипы, ID которых ещё нет в библиотеке. Некорректные файлы отклоняются до добавления клипов. Лимит файла импорта — 64 МБ.\nВ заголовке Library есть отдельные кнопки 📥 Import и 📤 Export. Apply bundled defaults применяет настройки сборки и добавляет недостающие стартовые клипы. Данные хранятся в этом профиле браузера. GitHub не синхронизирует клипы. Копия содержит сами данные клипов — храните её у себя.',
      updateTitle:'Обновление без потери данных',update:'Сначала экспортируйте резервную копию. Скачайте свежий ZIP с GitHub, распакуйте отдельно и скопируйте новые файлы в ту же папку, которую уже использует Chrome. Не удаляйте расширение. Нажмите обновление в chrome://extensions, обновите все вкладки Weavy и заново откройте настройки.\nУстановка из GitHub не обновляется автоматически.',
      troubleTitle:'Если что-то не работает',trouble:'Если клипы не сохранились, изменения остаются в открытой странице. Нажмите Retry, когда она появится; не закрывайте страницу до успешного сохранения. После ошибки сохранения настроек измените любую настройку для повтора.\nПри проблемах со вставкой проверьте Clipboard & Paste, попробуйте Copy only и вставьте вручную. До диагностики экспортируйте копию. Данные Diagnostics можно скопировать для сообщения об ошибке.',
      offline:'Справка входит в расширение и доступна без интернета.'
    }
  };
  function language(languages=[],preference='auto'){
    if(preference==='en'||preference==='ru')return preference;
    for(const locale of languages){const code=String(locale).toLowerCase().split('-')[0];if(code==='en'||code==='ru')return code;}
    return 'en';
  }
  globalThis.WeavyHelp={copy,language};
  if(typeof document==='undefined')return;
  const langGroup=document.getElementById('help-language');
  const langInputs=[...document.querySelectorAll('input[name="help-language"]')];
  const getLangValue=()=>langInputs.find(r=>r.checked)?.value||'auto';
  const setLangValue=val=>{const target=['auto','en','ru'].includes(val)?val:'auto';langInputs.forEach(r=>{r.checked=r.value===target;});};
  function render(preference){
    const lang=language(navigator.languages||[navigator.language],preference),strings=copy[lang];
    document.documentElement.lang=lang;document.title=strings.title;
    document.querySelectorAll('[data-help]').forEach(el=>el.textContent=strings[el.dataset.help]||'');
  }
  langInputs.forEach(r=>r.addEventListener('change',()=>{if(!r.checked)return;langInputs.forEach(o=>{if(o!==r)o.checked=false;});const val=r.value;render(val);chrome.storage.local.set({helpLanguage:val}).catch(()=>{});}));
  render('auto');
  const manifestVersion=globalThis.chrome?.runtime?.getManifest?.()?.version;
  if(manifestVersion)document.querySelectorAll('[data-version]').forEach(el=>el.textContent=manifestVersion);
  chrome.storage.local.get(['helpLanguage','settings']).then(result=>{
    const pref=['en','ru'].includes(result.helpLanguage)?result.helpLanguage:'auto';
    setLangValue(pref);render(pref);
    if(globalThis.WeavyAppearance){
      const A=WeavyAppearance,s=A.normalize(result.settings||{}),style=document.documentElement.style;
      const accent=s.settingsAccentColor,onAccent=A.foreground(accent);
      for(const [key,value] of Object.entries({'--page-bg':s.settingsBgColor,'--panel-bg':s.settingsPanelColor,'--page-fg':A.foreground(s.settingsBgColor),'--panel-fg':A.foreground(s.settingsPanelColor),'--accent':accent,'--on-accent':onAccent,'--pattern-size':s.settingsPatternSpacing+'px','--pattern':s.settingsPatternEnabled?`rgba(${A.rgb(A.foreground(s.settingsBgColor)).join(',')},${s.settingsPatternOpacity/100})`:'transparent'}))style.setProperty(key,value);
      style.colorScheme=A.foreground(s.settingsBgColor)==='#ffffff'?'dark':'light';
    }
  }).catch(()=>{});
})();
