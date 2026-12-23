        import { api, loadMe, loginOne, logout } from './jg-api.js';

        const detailPage = !!document.getElementById('detailView');
        const search = document.getElementById('mSearchInput');
        const newsId = new URLSearchParams(location.search).get('id');
        let userNickname = '';
        let pageLeaving = false;
        let stoppedVideo = null;
        const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        const home = () => location.assign('./');
        function openNews(id) { location.assign('./detail.html?id=' + encodeURIComponent(id)); }
        function searchKeyword() { try { return location.hash.startsWith('#/search/') ? decodeURIComponent(location.hash.slice(9)) : ''; } catch { return ''; } }
        function filterNews(keyword) { const q = keyword.trim().toLowerCase(); return allNews.filter(n => String(n.title || '').toLowerCase().includes(q) || String(n.content || '').toLowerCase().includes(q)); }
        let allNews = [];
        let popularNews = [];
        let rollingIndex = 0;
        let rollingInterval = null;
        let currentUser = null;
        let commentTimer = null;
        let currentNewsId = null;
        let commentMap = {};

        window.login = () => { loginOne('joygonews2').catch(() => {}); };
        window.loginOne = window.login;
        if (new URLSearchParams(location.search).get('one') === '1') { try { history.replaceState({}, '', location.pathname + location.hash); } catch (e) {} window.login(); }
        window.handleSignOut = async () => { if (confirm('로그아웃 하시겠습니까?')) { logout(); currentUser = null; userNickname = ''; await refreshAuthUI(null); showToast('로그아웃되었습니다.'); } };

        window.openDrawer = () => {
            document.getElementById('drawer').classList.add('active');
            document.getElementById('overlay').classList.add('active');
        };
        window.closeDrawer = () => {
            document.getElementById('drawer').classList.remove('active');
            document.getElementById('overlay').classList.remove('active');
        };
        document.getElementById('overlay').onclick = window.closeDrawer;

        document.getElementById('mThemeToggle').onclick = () => {
            const current = document.body.getAttribute('data-theme');
            const target = current === 'light' ? 'dark' : 'light';
            document.body.setAttribute('data-theme', target);
            localStorage.setItem('theme', target);
        };

        async function loadNews() {
            try {
                const j = await api('/api/joygonews2/news');
                allNews = j.articles || [];
                popularNews = [...allNews].sort((a,b) => (b.views || 0) - (a.views || 0)).slice(0, 10);
                if (!detailPage) { renderList(filterNews(search.value)); }
                initRollingSearch();
            } catch(e) { console.error(e); }
        }

        function renderList(filtered = null) {
            const grid = document.getElementById('mNewsGrid');
            const data = filtered || allNews;
            grid.innerHTML = '';
            data.forEach(news => {
                const thumbUrl = `https://img.youtube.com/vi/${esc(news.youtubeId)}/hqdefault.jpg`;
                const card = document.createElement('div');
                card.className = 'm-news-card';
                card.onclick = () => openNews(news.id);
                card.innerHTML = `
                    <div class="m-thumbnail-container">
                        <img src="${thumbUrl}" class="m-thumbnail-img" loading="lazy">
                        <div class="play-icon-overlay">▶</div>
                        <div class="duration-badge">${esc(news.duration || "00:00")}</div>
                    </div>
                    <div class="m-news-info">
                        <h3>${esc(news.title)}</h3>
                        <div class="m-news-meta">
                            <span>${esc(news.author || '조이고')}</span>
                            <span>조회수 ${news.views || 0}회</span>
                        </div>
                    </div>
                `;
                grid.appendChild(card);
            });
        }

        function initRollingSearch() {
            const box = document.getElementById('rollingBox');
            if(popularNews.length === 0) return;
            box.replaceChildren();
            popularNews.forEach((n, i) => {
                const item = document.createElement('div'); item.className = 'rolling-item' + (i === 0 ? ' active' : '');
                const rank = document.createElement('span'); rank.className = 'rolling-rank'; rank.textContent = i + 1;
                item.append(rank, document.createTextNode(' ' + (n.title || ''))); item.onclick = () => openNews(n.id); box.appendChild(item);
            });
            rollingIndex = 0;
            if(rollingInterval) clearInterval(rollingInterval);
            rollingInterval = setInterval(() => {
                const items = box.querySelectorAll('.rolling-item');
                if(items.length < 2) return;
                items[rollingIndex].classList.remove('active');
                rollingIndex = (rollingIndex + 1) % items.length;
                items[rollingIndex].classList.add('active');
            }, 3000);
        }

        window.handleRollingClick = (id, title) => {
            document.getElementById('mSearchInput').value = title;
            openNews(id);
        };

        window.copyCurrentLink = async () => {
            if (!currentNewsId) return;
            const shareUrl = `https://joygonews.uk/#/news/${encodeURIComponent(currentNewsId)}`;
            try { if (navigator.clipboard) await navigator.clipboard.writeText(shareUrl); else { const input = document.createElement('textarea'); input.value = shareUrl; document.body.appendChild(input); input.select(); const ok = document.execCommand('copy'); input.remove(); if (!ok) throw new Error('copy'); } showToast('뉴스 링크가 복사되었습니다.'); } catch(e) { prompt('뉴스 링크를 복사해주세요.', shareUrl); }
        };

        async function showDetail(id) {
            currentNewsId = id;
            const content = document.getElementById('mDetailContent');
            content.textContent = '상세 내용을 불러오는 중...';
            if (!sessionStorage.getItem(`viewed_${id}`)) {
                try { await api(`/api/joygonews2/news/${encodeURIComponent(id)}/views`, { method: 'POST' }); sessionStorage.setItem(`viewed_${id}`, 'true'); }
                catch (e) { console.error('조회수 업데이트 오류', e); }
            }
            let d = null;
            try { const j = await api(`/api/joygonews2/news/${encodeURIComponent(id)}`); d = j.article; } catch (e) { console.error(e); }
            if (pageLeaving) return;
            if(d) {
                document.getElementById('mDetailContent').innerHTML = `
                    <h2 style="margin-top:0; font-size:20px; line-height:1.4;">${esc(d.title)}</h2>
                    <div style="display:flex; justify-content:space-between; align-items:center; color:var(--text-muted); font-size:12px; margin-bottom:15px;">
                        <span>${esc(d.author || '조이고')} 기자 · ${d.createdAtMs ? new Date(d.createdAtMs).toLocaleDateString('ko-KR') : ''} · 약 ${Math.max(1, Math.ceil(String(d.content || '').length/500))}분</span>
                        <span>조회수 ${d.views || 0}회</span>
                    </div>
                    <div style="aspect-ratio:16/9; margin-bottom:20px; border-radius:12px; overflow:hidden; background:#000;">
                        <iframe width="100%" height="100%" src="https://www.youtube.com/embed/${esc(d.youtubeId)}" frameborder="0" allowfullscreen></iframe>
                    </div>
                    <div style="line-height:1.8; white-space:pre-wrap; font-size:15px; color:var(--text-main);">${esc(d.content)}</div>
                `;
            }
            else { content.textContent = '존재하지 않는 뉴스입니다.'; return; }
            loadComments(id);
        }

        function stopSubscriptions() {
            if (commentTimer) { clearInterval(commentTimer); commentTimer = null; }
        }
        window.closeDetail = home;
        window.addEventListener('pagehide', () => {
            pageLeaving = true; stopSubscriptions();
            const player = document.querySelector('#mDetailContent iframe');
            if (player) { stoppedVideo = { parent: player.parentNode, player }; player.remove(); }
        });
        window.addEventListener('pageshow', e => {
            if (!e.persisted) return; pageLeaving = false;
            if (stoppedVideo) { stoppedVideo.parent.appendChild(stoppedVideo.player); stoppedVideo = null; if(currentNewsId) loadComments(currentNewsId); }
            else if (detailPage && newsId) showDetail(newsId).catch(detailError);
        });
        function detailError(e) { console.error(e); if (!pageLeaving) document.getElementById('mDetailContent').textContent = '상세 내용을 불러오지 못했습니다.'; }
        window.shareTwitter = () => window.open('https://twitter.com/intent/tweet?url=' + encodeURIComponent(location.href), '_blank', 'noopener');

        function loadComments(nid) {
            stopSubscriptions();
            refreshComments(nid);
            commentTimer = setInterval(() => { if (!pageLeaving && currentNewsId === nid) refreshComments(nid); }, 5000);
        }

        async function refreshComments(nid) {
            if (nid !== currentNewsId) return;
            const listEl = document.getElementById('commentList');
            const countEl = document.getElementById('commentCount');
            if (!listEl) return;
            let comments;
            try { comments = (await api(`/api/joygonews2/news/${encodeURIComponent(nid)}/comments`)).comments || []; }
            catch (e) { console.error(e); return; }
            if (nid !== currentNewsId) return;
            countEl.innerText = comments.length;
            listEl.innerHTML = '';
            commentMap = {};
            if (!comments.length) {
                listEl.innerHTML = '<p style="text-align:center; color:gray; font-size:13px; padding:30px 0;">댓글이 없습니다.</p>';
                return;
            }
            comments.forEach(c => { commentMap[c.id] = c; renderCommentItem(listEl, c); });
        }

        function renderCommentItem(container, c) {
            const item = document.createElement('div');
            item.className = 'comment-item-group';
            item.id = `comment-group-${c.id}`;
            const photo = c.userImg || 'https://www.gstatic.com/images/branding/product/2x/avatar_anonymous_96x96dp.png';
            const dateStr = c.createdAtMs ? new Date(c.createdAtMs).toLocaleString('ko-KR') : '방금 전';
            const mine = currentUser && currentUser.uid === c.uid;
            const repliesHtml = (c.replies || []).map(r => {
                const rPhoto = r.userImg || 'https://www.gstatic.com/images/branding/product/2x/avatar_anonymous_96x96dp.png';
                const rDate = r.createdAtMs ? new Date(r.createdAtMs).toLocaleString('ko-KR') : '방금 전';
                const mineReply = currentUser && currentUser.uid === r.uid;
                return `
                    <div class="comment-item is-reply">
                        <img src="${esc(rPhoto)}" class="comment-user-img" onerror="this.src='https://www.gstatic.com/images/branding/product/2x/avatar_anonymous_96x96dp.png'">
                        <div class="comment-body">
                            <div class="comment-user-info">
                                <span class="comment-user-name">${esc(r.userName || '익명')}</span>
                                <span class="comment-date">${rDate}</span>
                            </div>
                            <div class="comment-text">${esc(r.text)}</div>
                            <div class="comment-actions">
                                <button class="action-btn report-btn" onclick="window.reportComment('${esc(r.id)}', 'reply', '${esc(c.id)}')">신고</button>
                                ${mineReply ? `<button class="action-btn delete-btn" onclick="window.deleteReply('${esc(c.id)}', '${esc(r.id)}')">삭제</button>` : ''}
                            </div>
                        </div>
                    </div>`;
            }).join('');
            item.innerHTML = `
                <div class="comment-item" id="c-${esc(c.id)}">
                    <img src="${esc(photo)}" class="comment-user-img" onerror="this.src='https://www.gstatic.com/images/branding/product/2x/avatar_anonymous_96x96dp.png'">
                    <div class="comment-body">
                        <div class="comment-user-info">
                            <span class="comment-user-name">${esc(c.userName || '익명')}</span>
                            <span class="comment-date">${dateStr}</span>
                        </div>
                        <div class="comment-text">${esc(c.text)}</div>
                        <div class="comment-actions">
                            <button class="action-btn reply-btn" onclick="window.toggleReplyForm('${esc(c.id)}')">답글</button>
                            <button class="action-btn report-btn" onclick="window.reportComment('${esc(c.id)}', 'comment')">신고</button>
                            ${mine ? `<button class="action-btn" onclick="window.editComment('${esc(c.id)}')">수정</button> <button class="action-btn delete-btn" onclick="window.deleteComment('${esc(c.id)}')">삭제</button>` : ''}
                        </div>
                        <div id="rf-${esc(c.id)}" class="reply-form-container">
                            <div class="comment-input-wrapper" style="margin-top:10px; background:white;">
                                <textarea id="ri-${esc(c.id)}" class="comment-textarea" placeholder="답글을 남겨보세요..."></textarea>
                                <div class="comment-submit-row">
                                    <button class="comment-submit-btn" onclick="window.submitReply('${esc(c.id)}')">등록</button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="reply-container" id="replies-${esc(c.id)}">${repliesHtml}</div>
            `;
            container.appendChild(item);
        }

        window.submitComment = async () => {
            if (!currentUser) return alert('로그인이 필요합니다.');
            if (!userNickname) return showToast('닉네임 설정이 필요합니다.');
            const text = document.getElementById('commentInput').value.trim();
            if (!text) return;
            try {
                await api(`/api/joygonews2/news/${encodeURIComponent(currentNewsId)}/comments`, { method: 'POST', body: { text: text } });
                document.getElementById('commentInput').value = '';
                showToast('댓글이 등록되었습니다.');
                refreshComments(currentNewsId);
            } catch (e) { console.error(e); showToast(e.message || '댓글 등록 실패'); }
        };

        window.submitReply = async (commentId) => {
            if (!currentUser) return alert('로그인이 필요합니다.');
            if (!userNickname) return showToast('닉네임 설정이 필요합니다.');
            const inputEl = document.getElementById(`ri-${commentId}`);
            const text = inputEl.value.trim();
            if (!text) return;
            try {
                await api(`/api/joygonews2/news/${encodeURIComponent(currentNewsId)}/comments/${encodeURIComponent(commentId)}/replies`, { method: 'POST', body: { text: text } });
                inputEl.value = '';
                document.getElementById(`rf-${commentId}`).classList.remove('active');
                showToast('답글이 등록되었습니다.');
                refreshComments(currentNewsId);
            } catch (e) { console.error(e); showToast(e.message || '답글 등록 실패'); }
        };

        window.editComment = async id => {
            try {
                const c = commentMap[id];
                if (!c || !currentUser || c.uid !== currentUser.uid) return;
                const value = prompt('댓글 수정:', c.text);
                if (value && value.trim() && value.trim() !== c.text) {
                    await api(`/api/joygonews2/news/${encodeURIComponent(currentNewsId)}/comments/${encodeURIComponent(id)}`, { method: 'PATCH', body: { text: value.trim() } });
                    showToast('수정되었습니다.');
                    refreshComments(currentNewsId);
                }
            } catch(e) { console.error(e); showToast('수정 실패'); }
        };
        window.deleteComment = async (cid) => {
            if (!confirm('삭제하시겠습니까?')) return;
            try {
                await api(`/api/joygonews2/news/${encodeURIComponent(currentNewsId)}/comments/${encodeURIComponent(cid)}`, { method: 'DELETE' });
                showToast('삭제되었습니다.');
                refreshComments(currentNewsId);
            } catch (e) { console.error(e); showToast(e.message || '삭제 실패'); }
        };

        window.deleteReply = async (commentId, replyId) => {
            if (!confirm('답글을 삭제하시겠습니까?')) return;
            try {
                await api(`/api/joygonews2/news/${encodeURIComponent(currentNewsId)}/comments/${encodeURIComponent(commentId)}/replies/${encodeURIComponent(replyId)}`, { method: 'DELETE' });
                showToast('삭제되었습니다.');
                refreshComments(currentNewsId);
            } catch (e) { console.error(e); showToast(e.message || '삭제 실패'); }
        };

        window.toggleReplyForm = id => document.getElementById(`rf-${id}`)?.classList.toggle('active');
        window.reportComment = async (id, type, commentId = null) => {
            if (!currentUser) return alert('로그인 후 이용 가능합니다.');
            const reason = prompt('신고 사유를 입력해주세요:');
            if(!reason) return;
            try {
                await api('/api/joygonews2/reports', {
                    method: 'POST',
                    body: { commentId: type === 'comment' ? id : commentId, newsId: currentNewsId, targetId: id, parentId: commentId, reason: reason, type: type }
                });
                showToast('신고가 접수되었습니다.');
            } catch (e) { console.error(e); showToast(e.message || '신고 접수 실패'); }
        };

        function updateCommentUI(user) {
            const guard = document.getElementById('commentAuthGuard');
            if (!guard) return;
            if (user && userNickname) {
                guard.innerHTML = `
                    <div class="comment-input-wrapper">
                        <textarea id="commentInput" class="comment-textarea" placeholder="건전한 댓글 문화를 만들어주세요."></textarea>
                        <div class="comment-submit-row">
                            <button class="comment-submit-btn" onclick="window.submitComment()">등록</button>
                        </div>
                    </div>
                `;
            } else {
                guard.innerHTML = `<div style="background:var(--bg-secondary); border:1px solid var(--border); border-radius:12px; padding:20px; text-align:center; margin-bottom:20px;"><button class="comment-submit-btn" onclick="window.login()">로그인 후 댓글 작성</button></div>`;
            }
        }

        function showToast(msg) {
            const t = document.getElementById('toast');
            t.innerText = msg;
            t.style.display = 'block';
            setTimeout(() => t.style.display = 'none', 3000);
        }

        function routeHome() {
            if (location.hash.startsWith('#/news/')) { let id = location.hash.slice(7); try { id = decodeURIComponent(id); } catch {} location.replace('./detail.html?id=' + encodeURIComponent(id)); return; }
            if (!detailPage) { search.value = searchKeyword(); renderList(filterNews(search.value)); }
        }
        document.body.dataset.theme = localStorage.getItem('theme') === 'dark' ? 'dark' : 'light';
        function clock() { const now = new Date(); document.getElementById('mDate').innerText = `${now.getFullYear()}.${now.getMonth()+1}.${now.getDate()}`; document.getElementById('mTime').innerText = now.toLocaleTimeString(); }
        clock(); setInterval(clock, 1000); fetchWeather();
        if (detailPage) { if (newsId) showDetail(newsId).catch(detailError); else document.getElementById('mDetailContent').textContent = '뉴스 ID가 없습니다.'; }
        else routeHome();
        loadNews();
        window.addEventListener('hashchange', routeHome);
        search.addEventListener('input', () => { if (!detailPage) renderList(filterNews(search.value)); });
        search.addEventListener('keydown', e => { if (e.key !== 'Enter') return; const q = search.value.trim(); if(detailPage) location.assign('./' + (q ? '#/search/' + encodeURIComponent(q) : '')); else { location.hash = q ? '#/search/' + encodeURIComponent(q) : ''; } });

        async function fetchWeather() {
            try {
                const res = await fetch(`https://api.openweathermap.org/data/2.5/weather?q=Seoul&appid=f9588dfba7000b48e2a636ba0ded59c5&units=metric&lang=kr`);
                const data = await res.json();
                document.getElementById('mWeather').innerText = `서울 ${Math.round(data.main.temp)}°C, ${data.weather[0].description}`;
            } catch(e) {}
        }

        let profileVersion = 0;
        async function refreshAuthUI(prefetched) {
            const version = ++profileVersion;
            const user = prefetched !== undefined ? prefetched : await loadMe();
            if (version !== profileVersion) return;
            currentUser = user; userNickname = '';
            const area = document.getElementById('mAuthBtn');
            area.replaceChildren();
            if (user) {
                const img = document.createElement('img'); img.src = user.photoURL || 'https://www.gstatic.com/images/branding/product/2x/avatar_anonymous_96x96dp.png'; img.className = 'user-profile-img'; img.alt = '계정 관리'; img.title = '계정 관리'; img.onclick = () => { location.href = '/account/'; }; area.appendChild(img);
                if (user.nickname) userNickname = user.nickname;
                else {
                    const nick = prompt('닉네임을 설정해주세요 (최대 10자)', (user.email || '').split('@')[0].slice(0,10));
                    if (nick && nick.trim() && nick.trim().length <= 10) {
                        try {
                            const j = await api('/api/joygonews2/me', { method: 'PATCH', body: { nickname: nick.trim() } });
                            currentUser = j.user || user; userNickname = j.user.nickname; showToast('닉네임 설정 완료!');
                        } catch(e) { console.error(e); showToast('닉네임을 저장하지 못했습니다.'); }
                    } else { showToast('닉네임 설정이 필요합니다. 계정 관리에서 설정해주세요.'); }
                }
            } else {
                const btn = document.createElement('button'); btn.className = 'login-btn-top'; btn.textContent = '로그인'; btn.onclick = window.login; area.appendChild(btn);
            }
            if (version !== profileVersion) return;
            updateCommentUI(currentUser); if (detailPage && currentNewsId && !pageLeaving) loadComments(currentNewsId);
        }
        refreshAuthUI();
