(() => {
  const copy={
    en:{
      title:'Weavy Clips Help',intro:'Save once. Reuse on your Weavy canvas.',back:'Settings',languageLabel:'Language',automatic:'Automatic',
      startTitle:"Save a clip",start:"On app.weavy.ai, select a node or group and press Alt+S or click the plus clipboard on the dock. A saved clip is pinned. If the selection is identical to the clipboard, Shift-click Save to capture the clipboard directly. Click a clip to paste, Shift-click it to copy, or right-click it for Download and Version history.\nThe toolbar popup also saves the clipboard from other tabs. Upgrading keeps your old toolbar action. Enable Quick popup on toolbar click under Settings → Backup. The sliders icon opens Settings in your preferred tab or side panel.",
      captureTitle:"Batch, history and downloads",capture:"Use Alt+B to review selected nodes. Shift-click Batch to read the current clipboard. Check individual nodes or Shift-click a range, set a group and press Ctrl+Enter. Separate clips omit links between nodes. Save all as one keeps the full original graph. Esc cancels.\nOpen History with Alt+H in the popup. Alt+G cycles projects and tags. Alt+T cycles types. Alt+C copies and Alt+D downloads. Hover or focus a capture to preview it. Click a title to copy or use Alt+I for the lightbox. Use left and right arrows to browse. Clearing History keeps the clips and their versions.\nSet Download filename under Clipboard & Paste. Try {project}_{shot}_{date}_{n}. Project uses the group or Weavy, shot uses the clip name and the counter starts at 001. Previewing a name leaves the counter unchanged.",
      searchTitle:"Find and organize",search:"Press Alt+K on Weavy or in Settings. Filter by type with Alt+1…5, cycle groups with Alt+G and put recently used clips first with Alt+R. Use arrows or Page Up and Page Down to select. Enter pastes on Weavy and copies in Settings. Shift+Enter copies on Weavy. Ctrl+Enter downloads the selected clip. Alt+P toggles pinning. In Settings, Alt+I opens the editor. Alt+Backspace removes an unlocked clip with a short Undo window.\nOn the dock, open Library to rename and filter clips. Use Clips Manager in Settings to edit content, duplicate clips or change their order. The shortcuts follow physical keys on English and Russian keyboards.",
      appearanceTitle:"Adjust the interface",appearance:"Choose Light, Dark or System in the popup or under Backup. Custom gives the dock and Settings separate tones. Custom supports full color via the picker or HEX, RGB and HSL input. The four appearance presets and your saved presets also contain the theme.\nDouble-click a slider to restore its default. To go beyond its scale, enter a number in the adjacent field. Opacity saturates at 100%. A translucent dock lets backdrop blur show through.",
      backupTitle:"Keep a backup",backup:"Copy settings creates a portable snapshot. In Import settings, read the clipboard, paste JSON or open a JSON file. Review the changes before applying them. Choose Apply & set as defaults to change future resets.\nFor clips and history, choose Backup → Export JSON or the download arrow in Library. Import JSON merges missing clip IDs and applies included settings. The file limit is 64 MiB. Keep exported files private. Clearing unlocked clips keeps locked items.",
      updateTitle:"Update safely",update:"Export a backup. Merge the update files into the same folder Chrome already uses. Keep the extension installed. Select Reload in chrome://extensions, refresh all Weavy tabs and reopen Settings. Unpacked installs require manual updates.",
      troubleTitle:"If a paste or save fails",trouble:"Paste unconfirmed means the canvas did not acknowledge the event. Check the canvas first. If nothing appeared, select Copy instead and paste manually. In Clipboard & Paste, debugger shortcuts are optional. Clipboard restoration is best effort and skips changed or unsupported data.\nFor a failed save, keep the page open and use Retry. Check Diagnostics before reporting an issue.",
      offline:'This guide is bundled with the extension and works offline.'
    },
    ru:{
      title:'Справка Weavy Clips',intro:'Сохраните один раз. Используйте снова на холсте Weavy.',back:'Настройки',languageLabel:'Язык',automatic:'Автоматически',
      startTitle:"Как сохранить клип",start:"На app.weavy.ai выделите узел или группу и нажмите Alt+S либо кнопку с плюсом на доке. Клип закрепится на доке. Если содержимое буфера уже совпадает с выделением, зажмите Shift и нажмите Save. Так можно сохранить буфер без повторного копирования. Клик по клипу вставляет его, Shift и клик копируют, а правая кнопка открывает меню со скачиванием и историей версий.\nВсплывающее окно расширения позволяет сохранять буфер из любой вкладки. После обновления кнопка расширения работает по-прежнему. Чтобы открывать быстрое окно, включите Quick popup on toolbar click в Settings → Backup. Кнопка с ползунками открывает настройки во вкладке или на боковой панели.",
      captureTitle:"Несколько узлов, история и скачивание",capture:"Нажмите Alt+B для просмотра выделенных узлов. Клик с Shift по кнопке Batch использует текущий буфер. Отметьте узлы по одному или выберите диапазон кликом с Shift. Задайте группу и нажмите Ctrl+Enter. При разделении теряются связи между узлами. Save all as one сохраняет весь исходный граф. Esc отменяет захват.\nВ быстром окне нажмите Alt+H для перехода в History. Alt+G переключает проекты и теги, Alt+T меняет тип. Alt+C копирует, Alt+D скачивает. Наведите курсор на клип или выберите его с клавиатуры. Клик по названию копирует клип. Alt+I открывает крупный просмотр, стрелки влево и вправо листают клипы. Очистка History сохраняет клипы и их версии.\nВ Clipboard & Paste → Download filename попробуйте {project}_{shot}_{date}_{n}. Project берётся из группы или заменяется на Weavy, shot берётся из названия клипа. Счётчик начинается с 001. Предпросмотр не расходует номер.",
      searchTitle:"Поиск и порядок",search:"Нажмите Alt+K на холсте или в настройках. Alt+1…5 переключает фильтры, Alt+G меняет группу, Alt+R выводит недавние клипы первыми. Выбирайте клип стрелками или клавишами Page Up и Page Down. Enter вставляет на холсте и копирует в настройках. Shift+Enter копирует на холсте. Ctrl+Enter скачивает файл, Alt+P меняет закрепление. Alt+I открывает редактор в настройках. Alt+Backspace удаляет незаблокированный клип. Действие можно отменить кнопкой Undo.\nВ Library можно переименовать и отфильтровать клипы. В Clips Manager можно изменить группу и содержимое, создать копию или поменять порядок. Сочетания работают по расположению клавиш в русской и английской раскладках.",
      appearanceTitle:"Оформление",appearance:"Выберите Light, Dark или System в быстром окне или разделе Backup. В режиме Custom у дока и страницы настроек свои оттенки. В режиме Custom доступны любые цвета через палитру и ввод HEX, RGB и HSL. Пресеты оформления сохраняют и выбранную тему.\nДвойной клик по ползунку возвращает значение по умолчанию. В соседнем поле можно ввести число за пределами шкалы. Непрозрачность достигает максимума при 100%. Чтобы увидеть размытие, уменьшите непрозрачность фона дока.",
      backupTitle:"Резервная копия",backup:"Copy settings копирует снимок настроек. В Import settings прочитайте буфер, вставьте JSON вручную или откройте файл. Проверьте список изменений. Кнопка Apply & set as defaults сохраняет новые значения для сброса.\nЧтобы сохранить клипы и историю, выберите Backup → Export JSON или стрелку вниз в Library. Import JSON добавляет клипы с новыми ID и применяет настройки из файла. Лимит файла — 64 МиБ. Храните копии в безопасном месте. Массовая очистка сохраняет заблокированные клипы.",
      updateTitle:"Обновление без потери данных",update:"Экспортируйте резервную копию. Скопируйте файлы обновления в ту же папку, из которой Chrome загрузил расширение. Оставьте расширение установленным. Нажмите «Обновить» в chrome://extensions, обновите все вкладки Weavy и заново откройте настройки. Распакованное расширение обновляется вручную.",
      troubleTitle:"Если вставка или сохранение не сработали",trouble:"Сообщение Paste unconfirmed означает, что холст не подтвердил вставку. Сначала проверьте результат. Если ничего не появилось, нажмите Copy instead и вставьте вручную. Режим отладки включается отдельно в Clipboard & Paste. При восстановлении буфера расширение пропускает изменившиеся данные и неподдерживаемые форматы.\nЕсли сохранить изменения не удалось, оставьте страницу открытой и нажмите Retry. Перед обращением за помощью проверьте раздел Diagnostics.",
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
  let languageChanged=false, themeChanged=false;
  langInputs.forEach(r=>r.addEventListener('change',()=>{
    if(!r.checked)return;
    languageChanged=true;
    setLangValue(r.value);
    render(r.value);
    chrome.storage.local.set({helpLanguage:r.value}).catch(()=>{});
  }));
  render('auto');
  const manifestVersion=globalThis.chrome?.runtime?.getManifest?.()?.version;
  if(manifestVersion)document.querySelectorAll('[data-version]').forEach(el=>el.textContent=manifestVersion);
  let settings={};
  function paint(){
    if(globalThis.WeavyAppearance){
      const A=WeavyAppearance,s=A.resolve(settings),style=document.documentElement.style;
      const panelFg=A.foreground(s.settingsPanelColor);
      const accent=A.contrastRatio(s.settingsAccentColor,s.settingsPanelColor)<2?panelFg:s.settingsAccentColor;
      const onAccent=A.foreground(accent);
      for(const [key,value] of Object.entries({'--page-bg':s.settingsBgColor,'--panel-bg':s.settingsPanelColor,'--page-fg':A.foreground(s.settingsBgColor),'--panel-fg':panelFg,'--accent':accent,'--on-accent':onAccent,'--pattern-size':s.settingsPatternSpacing+'px','--pattern':s.settingsPatternEnabled?`rgba(${A.rgb(A.foreground(s.settingsBgColor)).join(',')},${Math.min(1,s.settingsPatternOpacity/100)})`:'transparent'}))style.setProperty(key,value);
      style.colorScheme=A.foreground(s.settingsBgColor)==='#ffffff'?'dark':'light';
    }
  }
  function onStorage(changes,area){
    if(area!=='local')return;
    if(changes.settings){themeChanged=true;settings=changes.settings.newValue||{};paint();}
    if(changes.helpLanguage){
      languageChanged=true;
      const value=changes.helpLanguage.newValue||'auto';
      setLangValue(value);render(value);
    }
  }
  const stop=globalThis.WeavyAppearance?.watchTheme(paint);
  chrome.storage.onChanged?.addListener(onStorage);
  globalThis.addEventListener?.('pagehide',event=>{
    if(event.persisted)return;
    stop?.();
    chrome.storage.onChanged?.removeListener?.(onStorage);
  });
  chrome.storage.local.get(['helpLanguage','settings']).then(result=>{
    const pref=['en','ru'].includes(result.helpLanguage)?result.helpLanguage:'auto';
    if(!languageChanged){setLangValue(pref);render(pref);}
    if(!themeChanged){settings=result.settings||{};paint();}
  }).catch(()=>{});
})();
