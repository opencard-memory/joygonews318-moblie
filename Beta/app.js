
        import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
        import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
        import { getFirestore, collection, getDocs, getDoc, doc, setDoc, query, orderBy, updateDoc, increment, addDoc, serverTimestamp, deleteDoc, onSnapshot } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

        const firebaseConfig = {
            apiKey: "AIzaSyDOu8jfgNproVHenknRdsG-HPScyFMdO0k",
            authDomain: "joygonews318.firebaseapp.com",
            projectId: "joygonews318",
            storageBucket: "joygonews318.firebasestorage.app",
            appId: "1:18066193272:web:8a5e0e8e8a82d3e870e68d"
        };

        const app = initializeApp(firebaseConfig);
        const auth = getAuth(app);
        const db = getFirestore(app);
        const provider = new GoogleAuthProvider();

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
        let commentUnsubscribe = null;
        let currentNewsId = null;
        let replyUnsubscribes = {};
        let isGCSEScriptLoaded = false;

        window.login = () => signInWithPopup(auth, provider).catch(e => { console.error(e); showToast('로그인에 실패했습니다. 다시 시도해주세요.'); });
        window.handleSignOut = async () => { if (confirm('로그아웃 하시겠습니까?')) { try { await signOut(auth); } catch(e) { console.error(e); showToast('로그아웃 실패'); } } };
        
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
            const target = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
            document.body.dataset.theme = target; localStorage.setItem('theme', target);
        };
        window.openAI = () => {
            closeDrawer();
            document.getElementById('aiModal').style.display = 'flex';
        };
        window.closeAI = () => {
            document.getElementById('aiModal').style.display = 'none';
        };

        window.askKane = async () => {
            const input = document.getElementById('aiInputText');
            const chatArea = document.getElementById('aiChatArea');
            const q = input.value.trim();
            if(!q) return;

            addChatBubble('user', q);
            input.value = '';

            try {
                const cleanQ = q.replace(/\s/g, "");
                const docRef = doc(db, "kane_brain", cleanQ);
                const snap = await getDoc(docRef);

                if (snap.exists()) {
                    addChatBubble('kane', snap.data().answer);
                } else {
                    if (!currentUser) {
                        addChatBubble('kane', "아이고~! 그건 모르겠는데 로그인을 안 해서 가르쳐 줄 수가 없구먼! 👃");
                        return;
                    }
                    const newA = prompt(`'${q}'은(는) 모르겠구먼! 뭐라고 대답하면 좋겠나? (정성스럽게 가르쳐주게나!)`);
                    if (newA && newA.trim()) {
                        await setDoc(docRef, {
                            answer: newA.trim(),
                            author: currentUser.displayName || '익명',
                            uid: currentUser.uid,
                            createdAt: serverTimestamp()
                        });
                        addChatBubble('kane', "오케이! 방금 하나 배웠구먼. 다음엔 똑똑하게 답하겠네!");
                    } else {
                        addChatBubble('kane', "왜 안 가르쳐주나! 거러지 같은 질문만 하지 말고 좀 알려줘 봐!");
                    }
                }
            } catch (e) {
                console.error(e);
                addChatBubble('kane', "에러 났구먼! 나중에 다시 물어보게.");
            }
        };

        function addChatBubble(type, text) {
            const chatArea = document.getElementById('aiChatArea');
            const b = document.createElement('div');
            b.className = `ai-bubble ${type}`;
            b.innerText = text;
            chatArea.appendChild(b);
            chatArea.scrollTop = chatArea.scrollHeight;
        }

        async function loadNews() {
            try {
                const q = query(collection(db, "news"), orderBy("createdAt", "desc"));
                const snap = await getDocs(q);
                allNews = snap.docs.map(d => ({id: d.id, ...d.data()}));
                popularNews = [...allNews].sort((a,b) => (b.views || 0) - (a.views || 0)).slice(0, 10);
                
                if (!detailPage) { renderList(filterNews(search.value)); }
                initRollingSearch();
            } catch(e) { console.error(e); }
        }

        // 검색 결과 렌더링 (Google 맞춤검색 로직 포함)
        function renderList(filtered = null) {
            const grid = document.getElementById('mNewsGrid');
            const googleArea = document.getElementById('googleSearchArea');
            const data = filtered || allNews;
            
            grid.innerHTML = '';
            googleArea.style.display = 'none';

            if (data.length === 0) {
                grid.innerHTML = `
                    <div class="no-result-container">
                        <div style="font-size: 15px; color: var(--text-muted);">검색 결과가 없구먼...</div>
                        <div class="external-search-link" onclick="window.activateGoogleSearch()">외부 사이트에서 케인인님를! 찾아보는 나</div>
                    </div>
                `;
                return;
            }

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

        // Google 검색 스크립트 활성화 함수
        window.activateGoogleSearch = () => {
            const googleArea = document.getElementById('googleSearchArea');
            googleArea.style.display = 'block';
            
            if (!isGCSEScriptLoaded) {
                const script = document.createElement('script');
                script.async = true;
                script.src = "https://cse.google.com/cse.js?cx=35957b54a801a49f7";
                document.head.appendChild(script);
                isGCSEScriptLoaded = true;
                showToast('Google 맞춤검색을 불러오고 있구먼!');
            }
            
            // 검색어 자동 반영 (선택 사항: 현재 검색창의 값을 Google 검색창에 넣고 싶을 때)
            const currentKeyword = document.getElementById('mSearchInput').value;
            // GCSE가 로드된 후 검색어 실행은 GCSE API 가이드에 따라야 하지만, 
            // 여기서는 유저가 직접 입력할 수 있도록 렌더링만 합니다.
        };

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
            const shareUrl = `https://joygonews.uk/beta/#/news/${encodeURIComponent(currentNewsId)}`;
            try { if (navigator.clipboard) await navigator.clipboard.writeText(shareUrl); else { const input = document.createElement('textarea'); input.value = shareUrl; document.body.appendChild(input); input.select(); const ok = document.execCommand('copy'); input.remove(); if (!ok) throw new Error('copy'); } showToast('뉴스 링크가 복사되었습니다.'); } catch(e) { prompt('뉴스 링크를 복사해주세요.', shareUrl); }
        };

        async function showDetail(id) {
            currentNewsId = id;
            const content = document.getElementById('mDetailContent');
            content.textContent = '상세 내용을 불러오는 중...';
            const newsRef = doc(db, 'news', id);
            if (!sessionStorage.getItem(`viewed_${id}`)) {
                try { await updateDoc(newsRef, {views: increment(1)}); sessionStorage.setItem(`viewed_${id}`, 'true'); }
                catch (e) { console.error('조회수 업데이트 오류', e); }
            }
            const snap = await getDoc(newsRef);
            if (pageLeaving) return;
            if(snap.exists()) {
                const d = snap.data();
                document.getElementById('mDetailContent').innerHTML = `
                    <h2 style="margin-top:0; font-size:20px; line-height:1.4;">${esc(d.title)}</h2>
                    <div style="display:flex; justify-content:space-between; align-items:center; color:var(--text-muted); font-size:12px; margin-bottom:15px;">
                        <span>${esc(d.author || '조이고')} 기자 · ${d.createdAt ? new Date(d.createdAt.seconds*1000).toLocaleDateString('ko-KR') : ''} · 약 ${Math.max(1, Math.ceil(String(d.content || '').length/500))}분</span>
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
            if (commentUnsubscribe) commentUnsubscribe(); commentUnsubscribe = null;
            Object.values(replyUnsubscribes).forEach(unsub => unsub()); replyUnsubscribes = {};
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

        function loadComments(newsId) {
            const listEl = document.getElementById('commentList');
            const countEl = document.getElementById('commentCount');
            stopSubscriptions();
            const q = query(collection(db, "news", newsId, "comments"), orderBy("createdAt", "asc"));
            commentUnsubscribe = onSnapshot(q, (snap) => {
                Object.values(replyUnsubscribes).forEach(unsub => unsub()); replyUnsubscribes = {};
                countEl.innerText = snap.size;
                listEl.innerHTML = '';
                if (snap.empty) {
                    listEl.innerHTML = '<p style="text-align:center; color:gray; font-size:13px; padding:30px 0;">댓글이 없습니다.</p>';
                    return;
                }
                snap.forEach(ds => {
                    const c = { id: ds.id, ...ds.data() };
                    renderCommentItem(listEl, c);
                });
            });
        }

        function renderCommentItem(container, c) {
            const item = document.createElement('div');
            item.className = 'comment-item-group';
            item.id = `comment-group-${c.id}`;
            const photo = c.userImg || 'https://www.gstatic.com/images/branding/product/2x/avatar_anonymous_96x96dp.png';
            const dateStr = c.createdAt ? new Date(c.createdAt.seconds * 1000).toLocaleString('ko-KR') : '방금 전';
            item.innerHTML = `
                <div class="comment-item" id="c-${c.id}">
                    <img src="${esc(photo)}" class="comment-user-img" onerror="this.src='https://www.gstatic.com/images/branding/product/2x/avatar_anonymous_96x96dp.png'">
                    <div class="comment-body">
                        <div class="comment-user-info">
                            <span class="comment-user-name">${esc(c.userName || '익명')}</span>
                            <span class="comment-date">${dateStr}</span>
                        </div>
                        <div class="comment-text">${esc(c.text)}</div>
                        <div class="comment-actions">
                            <button class="action-btn reply-btn" onclick="window.toggleReplyForm('${c.id}')">답글</button>
                            <button class="action-btn report-btn" onclick="window.reportComment('${c.id}', 'comment')">신고</button>
                            ${currentUser && currentUser.uid === c.uid ? `<button class="action-btn" onclick="window.editComment('${c.id}')">수정</button> <button class="action-btn delete-btn" onclick="window.deleteComment('${c.id}')">삭제</button>` : ''}
                        </div>
                        <div id="rf-${c.id}" class="reply-form-container">
                            <div class="comment-input-wrapper" style="margin-top:10px; background:white;">
                                <textarea id="ri-${c.id}" class="comment-textarea" placeholder="답글을 남겨보세요..."></textarea>
                                <div class="comment-submit-row">
                                    <button class="comment-submit-btn" onclick="window.submitReply('${c.id}')">등록</button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="reply-container" id="replies-${c.id}"></div>
            `;
            container.appendChild(item);
            subscribeReplies(c.id);
        }

        function subscribeReplies(commentId) {
            if (replyUnsubscribes[commentId]) replyUnsubscribes[commentId]();
            const replyListEl = document.getElementById(`replies-${commentId}`);
            const q = query(collection(db, "news", currentNewsId, "comments", commentId, "replies"), orderBy("createdAt", "asc"));
            replyUnsubscribes[commentId] = onSnapshot(q, (snap) => {
                replyListEl.innerHTML = '';
                snap.forEach(ds => {
                    const r = { id: ds.id, ...ds.data() };
                    const rItem = document.createElement('div');
                    rItem.className = 'comment-item is-reply';
                    const photo = r.userImg || 'https://www.gstatic.com/images/branding/product/2x/avatar_anonymous_96x96dp.png';
                    const dateStr = r.createdAt ? new Date(r.createdAt.seconds * 1000).toLocaleString('ko-KR') : '방금 전';
                    rItem.innerHTML = `
                        <img src="${esc(photo)}" class="comment-user-img" onerror="this.src='https://www.gstatic.com/images/branding/product/2x/avatar_anonymous_96x96dp.png'">
                        <div class="comment-body">
                            <div class="comment-user-info">
                                <span class="comment-user-name">${esc(r.userName || '익명')}</span>
                                <span class="comment-date">${dateStr}</span>
                            </div>
                            <div class="comment-text">${esc(r.text)}</div>
                            <div class="comment-actions">
                                <button class="action-btn report-btn" onclick="window.reportComment('${r.id}', 'reply', '${commentId}')">신고</button>
                                ${currentUser && currentUser.uid === r.uid ? `<button class="action-btn delete-btn" onclick="window.deleteReply('${commentId}', '${r.id}')">삭제</button>` : ''}
                            </div>
                        </div>
                    `;
                    replyListEl.appendChild(rItem);
                });
            });
        }

        window.submitComment = async () => {
            if (!currentUser) return alert('로그인이 필요합니다.');
            if (!userNickname) return showToast('닉네임 설정이 필요합니다.');
            const text = document.getElementById('commentInput').value.trim();
            if (!text) return;
            try {
                await addDoc(collection(db, "news", currentNewsId, "comments"), {
                    createdAt: serverTimestamp(),
                    text: text,
                    uid: currentUser.uid,
                    userImg: currentUser.photoURL || '',
                    userName: userNickname
                });
                document.getElementById('commentInput').value = '';
                showToast('댓글이 등록되었습니다.');
            } catch (e) { console.error(e); }
        };

        window.submitReply = async (commentId) => {
            if (!currentUser) return alert('로그인이 필요합니다.');
            if (!userNickname) return showToast('닉네임 설정이 필요합니다.');
            const inputEl = document.getElementById(`ri-${commentId}`);
            const text = inputEl.value.trim();
            if (!text) return;
            try {
                await addDoc(collection(db, "news", currentNewsId, "comments", commentId, "replies"), {
                    createdAt: serverTimestamp(),
                    text: text,
                    uid: currentUser.uid,
                    userImg: currentUser.photoURL || '',
                    userName: userNickname
                });
                inputEl.value = '';
                document.getElementById(`rf-${commentId}`).classList.remove('active');
                showToast('답글이 등록되었습니다.');
            } catch (e) { console.error(e); }
        };

        window.editComment = async id => {
            try {
                const ref = doc(db, 'news', currentNewsId, 'comments', id), snap = await getDoc(ref);
                if (!snap.exists() || snap.data().uid !== currentUser?.uid) return;
                const value = prompt('댓글 수정:', snap.data().text);
                if (value && value.trim() && value.trim() !== snap.data().text) { await updateDoc(ref, {text: value.trim()}); showToast('수정되었습니다.'); }
            } catch(e) { console.error(e); showToast('수정 실패'); }
        };
        window.deleteComment = async (cid) => {
            if (!confirm('삭제하시겠습니까?')) return;
            try {
                await deleteDoc(doc(db, "news", currentNewsId, "comments", cid));
                showToast('삭제되었습니다.');
            } catch (e) { console.error(e); }
        };

        window.deleteReply = async (commentId, replyId) => {
            if (!confirm('답글을 삭제하시겠습니까?')) return;
            try {
                await deleteDoc(doc(db, "news", currentNewsId, "comments", commentId, "replies", replyId));
                showToast('삭제되었습니다.');
            } catch (e) { console.error(e); }
        };

        window.toggleReplyForm = (id) => {
            document.getElementById(`rf-${id}`).classList.toggle('active');
        };

        window.reportComment = async (id, type, commentId = null) => {
            if (!currentUser) return alert('로그인 후 이용 가능합니다.');
            const reason = prompt('신고 사유를 입력해주세요:');
            if(!reason) return;
            try {
                await addDoc(collection(db, "reports"), {
                    commentId: type === 'comment' ? id : commentId,
                    reporterUid: currentUser.uid,
                    newsId: currentNewsId,
                    targetId: id,
                    parentId: commentId,
                    reporter: currentUser.uid,
                    reason: reason,
                    type: type,
                    createdAt: serverTimestamp()
                });
                showToast('신고가 접수되었습니다.');
            } catch (e) { console.error(e); }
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
        onAuthStateChanged(auth, async user => {
            const version = ++profileVersion; currentUser = user; userNickname = '';
            const area = document.getElementById('mAuthBtn');
            area.replaceChildren();
            if (user) {
                const img = document.createElement('img'); img.src = user.photoURL || 'https://www.gstatic.com/images/branding/product/2x/avatar_anonymous_96x96dp.png'; img.className = 'user-profile-img'; img.alt = '로그아웃'; img.onclick = window.handleSignOut; area.appendChild(img);
                try {
                    const ref = doc(db, 'users', user.uid); const snap = await getDoc(ref);
                    if (version !== profileVersion) return;
                    if (snap.exists() && snap.data().nickname) userNickname = snap.data().nickname;
                    else {
                        const nick = prompt('닉네임을 설정해주세요 (최대 10자)', (user.displayName || '').slice(0,10));
                        if (nick && nick.trim() && nick.trim().length <= 10) {
                            await setDoc(ref, { uid:user.uid, nickname:nick.trim(), photoURL:user.photoURL, email:user.email, createdAt:serverTimestamp() }, {merge:true});
                            if (version !== profileVersion) return;
                            userNickname = nick.trim(); showToast('닉네임 설정 완료!');
                        } else { showToast('닉네임 설정이 필요합니다. 다시 로그인해주세요.'); }
                    }
                } catch(e) { console.error(e); showToast('사용자 정보를 불러오지 못했습니다.'); }
            } else {
                const btn = document.createElement('button'); btn.className = 'login-btn-top'; btn.textContent = '로그인'; btn.onclick = window.login; area.appendChild(btn);
            }
            if (version !== profileVersion) return;
            updateCommentUI(user); if (detailPage && currentNewsId && !pageLeaving) loadComments(currentNewsId);
        });
