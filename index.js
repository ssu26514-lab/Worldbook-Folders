import { eventSource, event_types } from "../../../../script.js";

const MODULE_NAME = 'worldbook-folders';

// 全局变量声明
let allWorldbookFolders = {};
let folders = {};
let selectMode = false;
let wbObserver = null;

jQuery(async () => {
    console.log(`[${MODULE_NAME}] Loading...`);

    // 监听世界书弹窗打开事件
    eventSource.on(event_types.WORLDINFO_SETTINGS_UPDATED, () => {
        setTimeout(initFolderUI, 500);
    });

    // 轮询确保抓到界面
    const checkInterval = setInterval(() => {
        const entriesList = document.getElementById('world_popup_entries_list');
        if (entriesList && !document.getElementById('wb-folder-controls')) {
            initFolderUI();
        }
    }, 1000);
});

// 【核心修复】：更可靠地获取当前选中的世界书名称
function getCurrentWorldbook() {
    const select = document.getElementById('world_editor_select');
    if (select && select.options.length > 0 && select.selectedIndex !== -1) {
        // 优先获取选中项的文本内容，这通常是世界书的真实名称
        const selectedText = select.options[select.selectedIndex].text;
        if (selectedText && selectedText !== 'Select World Info...') {
            return selectedText;
        }
        // 退而求其次，获取 value
        if (select.value) {
            return select.value;
        }
    }

    // 如果下拉菜单获取失败，尝试从其他可能的地方获取（作为备用方案）
    // 例如，某些版本的酒馆可能会在某个隐藏的 input 中存储当前世界书名称
    // 这里提供一个通用的 fallback，如果实在找不到，就使用一个默认的命名空间
    // 这样至少能保证功能可用，只是所有未命名的世界书会共享同一个文件夹结构
    console.warn(`[${MODULE_NAME}] 无法获取当前世界书名称，使用默认命名空间。`);
    return 'default_worldbook';
}

// 加载文件夹数据
function loadFolders() {
    const saved = localStorage.getItem('SillyTavern_WorldbookFolders');
    if (saved) {
        try {
            allWorldbookFolders = JSON.parse(saved);
        } catch (e) {
            allWorldbookFolders = {};
        }
    } else {
        allWorldbookFolders = {};
    }

    const currentWb = getCurrentWorldbook();
    folders = allWorldbookFolders[currentWb] || {};
}

// 保存文件夹数据
function saveFolders() {
    const currentWb = getCurrentWorldbook();
    allWorldbookFolders[currentWb] = folders;
    localStorage.setItem('SillyTavern_WorldbookFolders', JSON.stringify(allWorldbookFolders));
}

function initFolderUI() {
    const entriesContainer = document.getElementById('world_popup_entries_list');
    if (!entriesContainer) return;

    if (document.getElementById('wb-folder-controls')) return;

    const controlsHtml = `
        <div id="wb-folder-controls" style="display: flex; gap: 8px; margin-bottom: 12px; align-items: center; flex-wrap: wrap; font-size: 0.9em;">
            <div id="wb-create-folder-btn" class="menu_button" style="cursor: pointer; padding: 4px 10px; width: auto; min-width: 0; border-radius: 4px;">
                <i class="fa-solid fa-folder-plus"></i> 新建
            </div>
            <div id="wb-toggle-select-btn" class="menu_button" style="cursor: pointer; padding: 4px 10px; width: auto; min-width: 0; border-radius: 4px;">
                <i class="fa-solid fa-check-square"></i> 选择
            </div>
            <select id="wb-move-to-folder" class="text_pole" style="display: none; width: auto; min-width: 100px; padding: 3px 5px; height: auto; border-radius: 4px;">
                <option value="">移动到...</option>
            </select>
            <div id="wb-confirm-move-btn" class="menu_button" style="display: none; cursor: pointer; padding: 4px 10px; width: auto; min-width: 0; border-radius: 4px;">
                确认
            </div>
            <div id="wb-remove-from-folder-btn" class="menu_button" style="display: none; cursor: pointer; padding: 4px 10px; width: auto; min-width: 0; border-radius: 4px;">
                移出
            </div>
        </div>
    `;

    entriesContainer.insertAdjacentHTML('beforebegin', controlsHtml);

    document.getElementById('wb-create-folder-btn').addEventListener('click', createFolder);
    document.getElementById('wb-toggle-select-btn').addEventListener('click', toggleSelectMode);
    document.getElementById('wb-confirm-move-btn').addEventListener('click', moveSelectedToFolder);
    document.getElementById('wb-remove-from-folder-btn').addEventListener('click', removeSelectedFromFolder);

    // 使用 MutationObserver 监听酒馆原生条目列表的变化
    if (!wbObserver) {
        wbObserver = new MutationObserver((mutations) => {
            let shouldUpdate = false;
            for (let m of mutations) {
                if (m.addedNodes.length > 0 || m.removedNodes.length > 0) {
                    shouldUpdate = true;
                    break;
                }
            }
            if (shouldUpdate) {
                debouncedUpdate();
            }
        });
        wbObserver.observe(entriesContainer, { childList: true, subtree: false });
    }

    // 保留对 select 的监听作为双保险
    const wbSelect = document.getElementById('world_editor_select');
    if (wbSelect && !wbSelect.dataset.folderListenerBound) {
        wbSelect.addEventListener('change', debouncedUpdate);
        wbSelect.dataset.folderListenerBound = 'true';
    }

    // 初始执行一次
    debouncedUpdate();
}

// 防抖函数
let updateTimeout;
function debouncedUpdate() {
    clearTimeout(updateTimeout);
    updateTimeout = setTimeout(() => {
        loadFolders();
        renderFolderList();
        renderFolders();
    }, 150);
}

async function createFolder() {
    const folderName = prompt('输入文件夹名称:');
    if (!folderName || folderName.trim() === '') return;
    const trimmedName = folderName.trim();
    if (folders[trimmedName]) {
        alert('文件夹已存在！');
        return;
    }
    folders[trimmedName] = [];
    saveFolders();
    updateFolderSelect();
    renderFolders();
}

function toggleSelectMode() {
    selectMode = !selectMode;
    const btn = document.getElementById('wb-toggle-select-btn');
    const moveSelect = document.getElementById('wb-move-to-folder');
    const confirmBtn = document.getElementById('wb-confirm-move-btn');
    const removeBtn = document.getElementById('wb-remove-from-folder-btn');

    if (selectMode) {
        btn.style.background = 'var(--SmartThemeQuoteColor)';
        moveSelect.style.display = 'block';
        confirmBtn.style.display = 'block';
        removeBtn.style.display = 'block';
        addCheckboxesToEntries();
    } else {
        btn.style.background = '';
        moveSelect.style.display = 'none';
        confirmBtn.style.display = 'none';
        removeBtn.style.display = 'none';
        removeCheckboxesFromEntries();
    }
}

function addCheckboxesToEntries() {
    const entries = document.querySelectorAll('.world_entry');
    entries.forEach(entry => {
        if (entry.querySelector('.wb-entry-checkbox')) return;
        const uid = entry.getAttribute('uid');
        if (!uid) return;

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'wb-entry-checkbox';
        checkbox.dataset.uid = uid;
        checkbox.style.cssText = 'margin: 10px; transform: scale(1.5); cursor: pointer;';

        entry.insertBefore(checkbox, entry.firstChild);
    });
}

function removeCheckboxesFromEntries() {
    document.querySelectorAll('.wb-entry-checkbox').forEach(cb => cb.remove());
}

function moveSelectedToFolder() {
    const targetFolder = document.getElementById('wb-move-to-folder').value;
    if (!targetFolder) return alert('请选择目标文件夹');

    const checkedBoxes = document.querySelectorAll('.wb-entry-checkbox:checked');
    if (checkedBoxes.length === 0) return alert('请先选择条目');

    checkedBoxes.forEach(cb => {
        const uid = cb.dataset.uid;
        Object.keys(folders).forEach(f => {
            const idx = folders[f].indexOf(uid);
            if (idx > -1) folders[f].splice(idx, 1);
        });
        if (!folders[targetFolder].includes(uid)) folders[targetFolder].push(uid);
        cb.checked = false;
    });
    saveFolders();
    renderFolders();
}

function removeSelectedFromFolder() {
    document.querySelectorAll('.wb-entry-checkbox:checked').forEach(cb => {
        const uid = cb.dataset.uid;
        Object.keys(folders).forEach(f => {
            const idx = folders[f].indexOf(uid);
            if (idx > -1) folders[f].splice(idx, 1);
        });
        cb.checked = false;
    });
    saveFolders();
    renderFolders();
}

function updateFolderSelect() {
    const select = document.getElementById('wb-move-to-folder');
    if (!select) return;
    select.innerHTML = '<option value="">移动到...</option>';
    Object.keys(folders).forEach(f => {
        const opt = document.createElement('option');
        opt.value = f;
        opt.textContent = f;
        select.appendChild(opt);
    });
}

function renderFolders() {
    document.querySelectorAll('.world_entry').forEach(entry => {
        const uid = entry.getAttribute('uid');
        if (!uid) return;

        entry.querySelectorAll('.wb-folder-tag').forEach(tag => tag.remove());

        let belongsTo = null;
        Object.keys(folders).forEach(f => {
            if (folders[f].includes(uid)) belongsTo = f;
        });

        if (belongsTo) {
            const tag = document.createElement('span');
            tag.className = 'wb-folder-tag';
            tag.style.cssText = 'background: var(--SmartThemeBlurTintColor); border: 1px solid var(--SmartThemeBorderColor); padding: 1px 6px; border-radius: 10px; font-size: 11px; margin-right: 6px; display: inline-flex; align-items: center; opacity: 0.9; font-weight: normal; vertical-align: middle; color: var(--SmartThemeBodyColor);';
            tag.textContent = `📁 ${belongsTo}`;

            const nameInput = entry.querySelector('.world_entry_name');
            const header = entry.querySelector('.world_entry_header');

            if (nameInput) {
                nameInput.parentNode.insertBefore(tag, nameInput);
            } else if (header) {
                header.prepend(tag);
            } else {
                entry.prepend(tag);
            }
        }
    });
    updateFolderSelect();
    renderFolderList();
}

function renderFolderList() {
    const controls = document.getElementById('wb-folder-controls');
    let container = document.getElementById('wb-folder-list-container');

    // 移除之前“如果没有选中世界书就隐藏”的逻辑，强制显示
    if (controls) controls.style.display = 'flex';
    if (container) container.style.display = 'flex';

    if (!container) {
        const entriesContainer = document.getElementById('world_popup_entries_list');
        if (!entriesContainer) return;
        container = document.createElement('div');
        container.id = 'wb-folder-list-container';
        container.style.cssText = 'display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 15px; padding-bottom: 10px; border-bottom: 1px solid var(--SmartThemeBorderColor);';
        entriesContainer.parentNode.insertBefore(container, entriesContainer);
    }

    container.innerHTML = '';

    const allBtn = document.createElement('div');
    allBtn.className = 'menu_button';
    allBtn.style.cssText = 'padding: 4px 10px; border-radius: 4px; cursor: pointer; background: var(--SmartThemeQuoteColor); width: auto; min-width: 0;';
    allBtn.innerHTML = `<i class="fa-solid fa-layer-group"></i> 全部`;
    allBtn.onclick = () => {
        Array.from(container.children).forEach(c => c.style.background = '');
        allBtn.style.background = 'var(--SmartThemeQuoteColor)';
        filterByFolder(null);
    };
    container.appendChild(allBtn);

    Object.keys(folders).forEach(folderName => {
        const fBtn = document.createElement('div');
        fBtn.className = 'menu_button';
        fBtn.style.cssText = 'padding: 4px 10px; border-radius: 4px; cursor: pointer; display: flex; align-items: center; gap: 5px; width: auto; min-width: 0;';
        fBtn.innerHTML = `<i class="fa-solid fa-folder"></i> ${folderName} <span style="font-size:0.8em; opacity:0.7">(${folders[folderName].length})</span>`;

        fBtn.onclick = () => {
            Array.from(container.children).forEach(c => c.style.background = '');
            fBtn.style.background = 'var(--SmartThemeQuoteColor)';
            filterByFolder(folderName);
        };

        const delBtn = document.createElement('i');
        delBtn.className = 'fa-solid fa-times';
        delBtn.style.cssText = 'margin-left: 5px; color: var(--SmartThemeWarningColor); cursor: pointer; opacity: 0.6;';
        delBtn.onmouseover = () => delBtn.style.opacity = '1';
        delBtn.onmouseout = () => delBtn.style.opacity = '0.6';
        delBtn.onclick = (e) => {
            e.stopPropagation();
            if (confirm(`确定要删除文件夹 "${folderName}" 吗？\n(仅删除文件夹，里面的条目不会被删除)`)) {
                delete folders[folderName];
                saveFolders();
                renderFolders();
                filterByFolder(null);
            }
        };
        fBtn.appendChild(delBtn);
        container.appendChild(fBtn);
    });
}

function filterByFolder(folderName) {
    const entries = document.querySelectorAll('.world_entry');
    entries.forEach(entry => {
        const uid = entry.getAttribute('uid');
        if (!uid) return;

        if (folderName === null) {
            entry.style.display = '';
        } else {
            if (folders[folderName] && folders[folderName].includes(uid)) {
                entry.style.display = '';
            } else {
                entry.style.display = 'none';
            }
        }
    });
}
