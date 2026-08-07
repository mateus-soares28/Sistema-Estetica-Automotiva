const DataStore = {
    stateKey: '@autoaesthetic:state',
    schemaVersion: 2,

    getInitialState() {
        const today = new Date().toISOString().slice(0, 10);

        return {
            schemaVersion: this.schemaVersion,
            currentView: 'dashboard',
            selectedDate: today,
            agendaViewMode: 'semana',
            user: {
                nome: '',
                cargo: '',
                email: '',
                telefone: '',
                photo: '',
                twoFactorEnabled: false,
                notificacoesEmail: false,
                notificacoesAgenda: false,
                notificacoesWhatsApp: false
            },
            filters: {
                clientes: { busca: '', status: 'todos', ordem: 'recentes' },
                veiculos: { status: 'todos', ordem: 'recentes' },
                servicos: { busca: '', categoria: 'todos' },
                os: { status: 'todos' }
            },
            empresa: {
                nome: '',
                telefone: '',
                cidade: '',
                responsavel: ''
            },
            auth: {
                isAuthenticated: false,
                lastError: ''
            },
            clientes: [],
            veiculos: [],
            servicos: [],
            agendamentos: [],
            ordensServico: [],
            financeiro: {
                receitas: [],
                despesas: []
            },
            estoque: []
        };
    },

    // Trocar por GET /estado, /clientes, /veiculos etc. quando o backend estiver pronto.
    async load() {
        const storedState = localStorage.getItem(this.stateKey);

        if (!storedState) {
            return this.getInitialState();
        }

        try {
            return this.migrate(JSON.parse(storedState));
        } catch (error) {
            console.warn('Estado local inválido. Reiniciando dados.', error);
            return this.getInitialState();
        }
    },

    // Trocar por POST/PUT/DELETE no backend quando o banco de dados for integrado.
    async save(state) {
        localStorage.setItem(this.stateKey, JSON.stringify(state));
        return state;
    },

    async update(updater) {
        const nextState = updater(MicroSaaS.state);
        MicroSaaS.state = await this.save(nextState);
        return MicroSaaS.state;
    },

    migrate(state) {
        const initialState = this.getInitialState();

        return {
            ...initialState,
            ...state,
            schemaVersion: this.schemaVersion,
            selectedDate: state.selectedDate || initialState.selectedDate,
            agendaViewMode: state.agendaViewMode || initialState.agendaViewMode,
            filters: {
                clientes: { ...initialState.filters.clientes, ...(state.filters?.clientes || {}) },
                veiculos: { ...initialState.filters.veiculos, ...(state.filters?.veiculos || {}) },
                servicos: { ...initialState.filters.servicos, ...(state.filters?.servicos || {}) },
                os: { ...initialState.filters.os, ...(state.filters?.os || {}) }
            },
            empresa: {
                ...initialState.empresa,
                ...(state.empresa || {})
            },
            user: {
                ...initialState.user,
                ...(state.user || {})
            },
            clientes: this.safeArray(state.clientes),
            veiculos: this.safeArray(state.veiculos),
            servicos: this.safeArray(state.servicos),
            agendamentos: this.safeArray(state.agendamentos),
            ordensServico: this.safeArray(state.ordensServico),
            estoque: this.safeArray(state.estoque),
            financeiro: {
                receitas: this.safeArray(state.financeiro?.receitas),
                despesas: this.safeArray(state.financeiro?.despesas)
            }
        };
    },

    safeArray(value) {
        return Array.isArray(value) ? value : [];
    }
};

const MicroSaaS = {
    async init() {
        this.state = await DataStore.load();
        this.state = this.cleanOrphanFinancialEntries(this.state);
        await DataStore.save(this.state);
        this.bindEvents();
        this.render();
        this.updateSidebarCompanyName();
    },

    async navigate(viewName) {
        this.state.currentView = viewName;
        await DataStore.save(this.state);
        this.render();
    },

    bindEvents() {
        document.querySelectorAll('#sidebar-nav [data-view]').forEach((item) => {
            item.addEventListener('click', (event) => {
                event.preventDefault();
                const view = event.currentTarget.dataset.view;
                if (view) {
                    this.navigate(view);
                }
            });
        });

        document.querySelectorAll('[data-submenu-toggle]').forEach((button) => {
            button.addEventListener('click', () => {
                const group = button.closest('.nav-group');
                group?.classList.toggle('open');
            });
        });

        document.querySelector('.header .btn-primary').addEventListener('click', () => {
            this.navigate('os').then(() => this.openOSModal());
        });

        // Delegated handler: funciona mesmo que o botão seja criado depois do bind
        document.addEventListener('click', async (event) => {
            const btn = event.target.closest && event.target.closest('.btn-date');
            if (!btn) return;

            // Atualiza data selecionada para hoje e abre a agenda no modo dia
            await DataStore.update((state) => ({ ...state, selectedDate: this.todayISO(), agendaViewMode: 'dia' }));
            await this.navigate('agenda');
        });

        this.bindHeaderMenu();
        this.updateSidebarProfileAvatar();
    },

    render() {
        this.updateActiveNav();

        const views = {
            dashboard: () => this.renderDashboard(),
            agenda: () => this.renderAgendaView(),
            clientes: () => this.renderClientesView(),
            veiculos: () => this.renderVeiculosView(),
            servicos: () => this.renderServicosView(),
            estoque: () => this.renderEstoqueView(),
            os: () => this.renderOrdensServicoView(),
            osFinalizadas: () => this.renderOSFinalizadasView(),
            financeiro: () => this.renderFinanceiroView(),
            relatorios: () => this.renderPlaceholder('Relatórios'),
            empresa: () => this.renderEmpresaView(),
            perfil: () => this.renderPerfilView(),
            equipe: () => this.renderPlaceholder('Gerenciar Equipe', 'Cadastre e defina permissões para outros funcionários.'),
            planos: () => this.renderPlaceholder('Planos e Faturamento', 'Gerencie assinatura, notas fiscais e upgrades de recursos.'),
            suporte: () => this.renderPlaceholder('Suporte / Ajuda', 'Acesse tutoriais e suporte técnico.')
        };

        const renderView = views[this.state.currentView] || views.dashboard;

        if (!this.state.auth?.isAuthenticated) {
            return this.renderLoginView();
        }

        renderView();
    },

    renderLoginView() {
        const content = document.getElementById('app-content');
        const loginPage = document.getElementById('login-page');

        if (!loginPage || !content) {
            return;
        }

        document.body.classList.add('login-active');
        content.innerHTML = '';
        loginPage.hidden = false;
        loginPage.innerHTML = `
            <div class="login-card">
                <div class="login-brand">
                    <h1>Auto Estética</h1>
                    <p>Gestão Premium para sua empresa. Insira as credenciais fornecidas pelo administrador da plataforma.</p>
                </div>
                ${this.state.auth.lastError ? `<div class="login-error">${this.escapeHTML(this.state.auth.lastError)}</div>` : ''}
                <form class="auth-form" id="login-form">
                    <label>Usuário
                        <input type="text" name="username" autocomplete="username" required placeholder="Digite seu usuário">
                    </label>
                    <label>Senha
                        <input type="password" name="password" autocomplete="current-password" required placeholder="Digite sua senha">
                    </label>
                    <button class="btn btn-primary" type="submit">Entrar</button>
                </form>
                <div class="login-footer">
                    <p>Credenciais emitidas pelo proprietário da plataforma.</p>
                </div>
            </div>
        `;

        document.getElementById('login-form')?.addEventListener('submit', (event) => this.handleLogin(event));
    },

    async handleLogin(event) {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        const username = formData.get('username')?.toString().trim();
        const password = formData.get('password')?.toString().trim();

        const validUsers = this.getValidUsers();
        const matchedUser = validUsers.find((user) => user.username === username && user.password === password);

        if (!matchedUser) {
            await DataStore.update((state) => ({
                ...state,
                auth: {
                    ...state.auth,
                    lastError: 'Usuário ou senha incorretos. Verifique as credenciais e tente novamente.'
                }
            }));
            this.renderLoginView();
            return;
        }

        await DataStore.update((state) => ({
            ...state,
            auth: {
                isAuthenticated: true,
                lastError: ''
            },
            user: {
                ...state.user,
                nome: matchedUser.nome,
                cargo: matchedUser.cargo,
                email: matchedUser.email || state.user.email,
                telefone: matchedUser.telefone || state.user.telefone
            }
        }));

        this.initializeAfterLogin();
    },

    initializeAfterLogin() {
        document.body.classList.remove('login-active');
        document.getElementById('login-page').hidden = true;
        this.updateSidebarCompanyName();
        this.bindHeaderMenu();
        this.render();
    },

    getValidUsers() {
        return [
            {
                username: 'cliente01',
                password: 'SenhaForte123!',
                nome: 'Auto Estética Cliente',
                cargo: 'Administrador',
                email: 'cliente01@autoestetica.com.br'
            }
        ];
    },

    updateActiveNav() {
        document.querySelectorAll('.nav-item, .nav-subitem').forEach((item) => {
            item.classList.toggle('active', item.dataset.view === this.state.currentView);
        });

        document.querySelectorAll('.nav-group').forEach((group) => {
            const hasActiveChild = Boolean(group.querySelector(`[data-view="${this.state.currentView}"]`));
            group.classList.toggle('open', hasActiveChild);
            group.querySelector('.nav-parent')?.classList.toggle('active', hasActiveChild);
        });
    },

    renderDashboard() {
        const content = document.getElementById('app-content');
        const metrics = this.getDashboardMetrics();
        const empresaPreenchida = Boolean(this.state.empresa.nome);

        content.innerHTML = `
            <div class="page-header">
                <div>
                    <h2>Painel</h2>
                    <p>${empresaPreenchida ? `Resumo operacional de ${this.escapeHTML(this.state.empresa.nome)}.` : 'Configure os dados da empresa no menu Empresa para iniciar o uso do sistema.'}</p>
                </div>
                <button class="btn-date"><i class='bx bx-calendar'></i> Hoje</button>
            </div>
            ${!empresaPreenchida ? `<div class="dashboard-banner"><p>Os dados da empresa ainda não foram preenchidos. Acesse Empresa para configurar sua empresa e vincular seus registros ao sistema.</p><button class="btn btn-primary" type="button" data-target-view="empresa">Configurar Empresa</button></div>` : ''}

            <div class="stats-grid">
                ${this.renderStatCard('bx-calendar-event', 'Agendamentos', metrics.agendamentosHoje, 'Hoje', 'agenda')}
                ${this.renderStatCard('bx-user', 'Clientes', this.state.clientes.length, 'Cadastrados', 'clientes')}
                ${this.renderStatCard('bx-check-circle', 'Ordens Finalizadas', metrics.ordensFinalizadas, 'Finalizadas', 'osFinalizadas')}
                ${this.renderStatCard('bx-file', 'Ordens em Aberto', metrics.ordensAbertas, 'Ativas', 'os')}
                ${this.renderStatCard('bx-wallet', 'Receita Mensal', metrics.receitaMensal, 'Ativa', 'financeiro')}
                ${this.renderStatCard('bx-line-chart', 'Lucro Estimado', metrics.lucroEstimado, 'Fluxo', 'financeiro')}
            </div>

            <div class="main-grid">
                <div class="card">
                    <div class="card-header">
                        <h3 class="card-title">Faturamento Mensal</h3>
                    </div>
                    ${this.renderChart(metrics.faturamentoMensal)}
                </div>
                <div>
                    <div class="card card-transparent">
                        <h3 class="card-title card-title-spaced">Agenda do Dia</h3>
                        ${this.renderAgendaResumo()}
                    </div>
                    <div class="alert-box">
                        <div class="alert-header">
                            <i class='bx bx-error-alt'></i>
                            Estoque baixo
                        </div>
                        ${this.renderEstoqueBaixo()}
                    </div>
                </div>
            </div>

            <div class="card">
                <div class="card-header">
                    <h3 class="card-title">Últimos Agendamentos</h3>
                    <a href="#" class="card-link" data-target-view="agenda">Ver Todos</a>
                </div>
                ${this.renderTabelaAgendamentos()}
            </div>
        `;

        this.bindDashboardEvents();
    },

    bindDashboardEvents() {
        this.bindTargetLinks();
    },

    renderEmpresaView() {
        const content = document.getElementById('app-content');
        const empresa = this.state.empresa;

        content.innerHTML = `
            <div class="page-header">
                <div>
                    <h2>Empresa</h2>
                    <p>Preencha os dados da empresa para utilizar o sistema com informações vinculadas.</p>
                </div>
            </div>

            <div class="setup-card">
                <div>
                    <span class="section-label">Configuração da empresa</span>
                    <h3>Dados da empresa</h3>
                    <p>Essas informações serão usadas em orçamentos, OS e relatórios fiscais.</p>
                </div>
                <form class="company-form" id="company-form">
                    <label>Nome da empresa
                        <input type="text" name="nome" placeholder="Ex.: Estética Automotiva Premium" value="${this.escapeHTML(empresa.nome)}">
                    </label>
                    <label>Telefone
                        <input type="tel" name="telefone" placeholder="(00) 00000-0000" value="${this.escapeHTML(empresa.telefone)}">
                    </label>
                    <label>Cidade
                        <input type="text" name="cidade" placeholder="Cidade/UF" value="${this.escapeHTML(empresa.cidade)}">
                    </label>
                    <label>Responsável
                        <input type="text" name="responsavel" placeholder="Nome do responsável" value="${this.escapeHTML(empresa.responsavel)}">
                    </label>
                    <button class="btn btn-primary" type="submit">Salvar Dados</button>
                </form>
            </div>
        `;

        this.bindCompanyForm();
        this.bindTargetLinks();
    },

    bindCompanyForm() {
        document.getElementById('company-form').addEventListener('submit', async (event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);

            await DataStore.update((state) => ({
                ...state,
                empresa: {
                    nome: formData.get('nome').trim(),
                    telefone: formData.get('telefone').trim(),
                    cidade: formData.get('cidade').trim(),
                    responsavel: formData.get('responsavel').trim()
                }
            }));

            this.updateSidebarCompanyName();
            this.renderEmpresaView();
        });
    },

    renderAgendaView() {
        const content = document.getElementById('app-content');
        const days = this.getVisibleDays();
        const hours = ['08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00', '20:00'];

        content.innerHTML = `
            <div class="calendar-container">
                <div class="calendar-header-top">
                    <div class="calendar-title-nav">
                        <h2>${this.formatMonthTitle(this.state.selectedDate)}</h2>
                        <div class="calendar-nav-group">
                            <button class="calendar-nav-btn" data-agenda-nav="-1"><i class='bx bx-chevron-left'></i></button>
                            <button class="calendar-nav-btn" data-agenda-today>Hoje</button>
                            <button class="calendar-nav-btn" data-agenda-nav="1"><i class='bx bx-chevron-right'></i></button>
                        </div>
                    </div>
                    <div class="calendar-view-group">
                        ${['dia', 'semana', 'mês'].map((mode) => `
                            <button class="calendar-view-btn ${this.state.agendaViewMode === mode ? 'active' : ''}" data-agenda-mode="${mode}">${this.capitalize(mode)}</button>
                        `).join('')}
                    </div>
                </div>

                <div class="calendar-grid app-calendar-grid" style="grid-template-columns: 76px repeat(${days.length}, minmax(130px, 1fr));">
                    <div class="calendar-cell calendar-header-cell"></div>
                    ${days.map((day) => `
                        <div class="calendar-cell calendar-header-cell ${day.iso === this.todayISO() ? 'today' : ''}">
                            <span class="day-name">${day.weekday}</span>
                            <span class="day-number">${day.day}</span>
                        </div>
                    `).join('')}
                    ${hours.map((hour) => `
                        <div class="calendar-cell calendar-time-cell">${hour}</div>
                        ${days.map((day) => this.renderCalendarCell(day.iso, hour)).join('')}
                    `).join('')}
                </div>

                <div class="calendar-legend">
                    ${['Agendado', 'Confirmado', 'Em execução', 'Finalizado', 'Cancelado'].map((status) => `
                        <div class="legend-item"><div class="legend-color ${this.getAgendaEventClass(status)}"></div> ${status}</div>
                    `).join('')}
                </div>
            </div>
        `;

        this.bindAgendaEvents();
    },

    renderCalendarCell(date, hour) {
        const items = this.state.agendamentos.filter((item) => item.data === date && item.hora === hour);

        return `
            <button class="calendar-cell calendar-slot" data-date="${date}" data-hour="${hour}">
                ${items.map((item) => `
                    <span class="calendar-event ${this.getAgendaEventClass(item.status)}" data-id="${item.id}">
                        <span class="calendar-event-title">${this.escapeHTML(item.servico || 'Serviço')}</span>
                        <span class="calendar-event-desc">${this.escapeHTML(item.cliente || 'Cliente')} ${item.veiculo ? `- ${this.escapeHTML(item.veiculo)}` : ''}</span>
                        <span class="calendar-event-status">${this.escapeHTML(item.status || 'Agendado')}</span>
                    </span>
                `).join('')}
            </button>
        `;
    },

    bindAgendaEvents() {
        document.querySelectorAll('[data-agenda-nav]').forEach((button) => {
            button.addEventListener('click', async () => {
                const step = Number(button.dataset.agendaNav);
                const selected = new Date(`${this.state.selectedDate}T00:00:00`);
                const amount = this.state.agendaViewMode === 'dia' ? 1 : this.state.agendaViewMode === 'semana' ? 7 : 30;
                selected.setDate(selected.getDate() + (step * amount));
                await DataStore.update((state) => ({ ...state, selectedDate: this.toISODate(selected) }));
                this.renderAgendaView();
            });
        });

        document.querySelector('[data-agenda-today]').addEventListener('click', async () => {
            await DataStore.update((state) => ({ ...state, selectedDate: this.todayISO() }));
            this.renderAgendaView();
        });

        document.querySelectorAll('[data-agenda-mode]').forEach((button) => {
            button.addEventListener('click', async () => {
                await DataStore.update((state) => ({ ...state, agendaViewMode: button.dataset.agendaMode }));
                this.renderAgendaView();
            });
        });

        document.querySelectorAll('.calendar-slot').forEach((slot) => {
            slot.addEventListener('click', () => {
                this.openOSModal({ data: slot.dataset.date, hora: slot.dataset.hour });
            });
        });
    },

    renderClientesView() {
        const content = document.getElementById('app-content');
        const clientes = this.getFilteredClientes();

        content.innerHTML = `
            <div class="page-header">
                <div>
                    <h2>Clientes</h2>
                    <p>Cadastre e organize os clientes da empresa.</p>
                </div>
                <button class="btn btn-primary" data-open-modal="cliente"><i class='bx bx-plus'></i> Novo Cliente</button>
            </div>

            <div class="filter-bar">
                <div class="filter-search">
                    <i class='bx bx-search'></i>
                    <input type="text" placeholder="Buscar por nome, telefone ou e-mail..." value="${this.escapeHTML(this.state.filters.clientes.busca)}" data-filter="clientes.busca">
                </div>
                <div class="filter-actions">
                    <select class="filter-btn" data-filter="clientes.status">
                        ${this.renderOptions(['todos', 'ativo', 'inativo'], this.state.filters.clientes.status)}
                    </select>
                    <select class="filter-btn" data-filter="clientes.ordem">
                        ${this.renderOptions(['recentes', 'nome', 'maior valor'], this.state.filters.clientes.ordem)}
                    </select>
                </div>
            </div>

            <div class="card table-card">
                ${clientes.length ? this.renderClientesTable(clientes) : this.renderEmptyState('Nenhum cliente cadastrado.', 'Use o botão Novo Cliente para registrar o primeiro cliente da empresa.')}
            </div>
        `;

        document.querySelector('[data-open-modal="cliente"]').addEventListener('click', () => this.openClienteModal());
        this.bindFilters();
        this.bindClientActions();
    },

    renderClientesTable(clientes) {
        return `
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Cliente</th>
                            <th>Telefone</th>
                            <th>E-mail</th>
                            <th>Veículos</th>
                            <th>Situação</th>
                            <th class="text-right">Ações</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${clientes.map((cliente) => `
                            <tr>
                                <td class="client-name">${this.escapeHTML(cliente.nome)}</td>
                                <td>${this.escapeHTML(cliente.telefone || 'Não informado')}</td>
                                <td>${this.escapeHTML(cliente.email || 'Não informado')}</td>
                                <td>${this.getClientVehicles(cliente.id).length}</td>
                                <td><span class="status ${cliente.status === 'ativo' ? 'concluido' : 'agendado'}">${this.capitalize(cliente.status)}</span></td>
                                <td class="text-right">
                                    <button class="icon-action" data-edit-cliente="${cliente.id}"><i class='bx bx-edit'></i></button>
                                    <button class="icon-action" data-delete-cliente="${cliente.id}" title="Excluir cliente"><i class='bx bx-trash'></i></button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    },

    renderVeiculosView() {
        const content = document.getElementById('app-content');
        const veiculos = this.getFilteredVeiculos();

        content.innerHTML = `
            <div class="page-header">
                <div>
                    <h2>Veículos</h2>
                    <p>Controle os veículos cadastrados e seus estágios de atendimento.</p>
                </div>
                <button class="btn btn-primary" data-open-modal="veiculo"><i class='bx bx-plus'></i> Novo Veículo</button>
            </div>

            <div class="vehicles-top-bar">
                <div class="filter-tabs">
                    ${[
                        ['todos', 'Todos'],
                        ['em serviço', 'Em Serviço'],
                        ['aguardando peças', 'Aguardando Peças']
                    ].map(([value, label]) => `
                        <button class="filter-tab ${this.state.filters.veiculos.status === value ? 'active' : ''}" data-vehicle-status="${value}">${label}</button>
                    `).join('')}
                </div>
                <select class="sort-dropdown" data-filter="veiculos.ordem">
                    ${this.renderOptions(['recentes', 'placa', 'marca/modelo'], this.state.filters.veiculos.ordem)}
                </select>
            </div>

            ${veiculos.length ? this.renderVeiculosGrid(veiculos) : this.renderEmptyState('Nenhum veículo cadastrado.', 'Use o botão Novo Veículo para criar o primeiro registro.')}
        `;

        document.querySelector('[data-open-modal="veiculo"]').addEventListener('click', () => this.openVeiculoModal());
        document.querySelectorAll('[data-vehicle-status]').forEach((button) => {
            button.addEventListener('click', async () => {
                await DataStore.update((state) => ({
                    ...state,
                    filters: {
                        ...state.filters,
                        veiculos: { ...state.filters.veiculos, status: button.dataset.vehicleStatus }
                    }
                }));
                this.renderVeiculosView();
            });
        });
        this.bindFilters();
        this.bindVehicleActions();
    },

    renderVeiculosGrid(veiculos) {
        return `
            <div class="vehicles-grid">
                ${veiculos.map((veiculo) => `
                    <div class="vehicle-card">
                        <div class="vehicle-img-placeholder">
                            <i class='bx bxs-car'></i>
                            <div class="vehicle-status-badge ${this.getVehicleStatusClass(veiculo.status)}">${this.escapeHTML(veiculo.status)}</div>
                        </div>
                        <div class="vehicle-info">
                            <div class="vehicle-header">
                                <h3>${this.escapeHTML(`${veiculo.marca} ${veiculo.modelo}`.trim() || 'Veículo')}</h3>
                                <button class="icon-action" data-edit-veiculo="${veiculo.id}"><i class='bx bx-edit'></i></button>
                            </div>
                            <div class="vehicle-details">${this.escapeHTML(veiculo.ano || 'Ano não informado')}</div>
                            <div class="license-plate">${this.escapeHTML(veiculo.placa || 'SEM PLACA')}</div>
                            <div class="vehicle-client">
                                <i class='bx bx-user'></i>
                                <span>${this.escapeHTML(this.getClienteName(veiculo.clienteId))}</span>
                            </div>
                            ${this.renderVehicleGallery(veiculo)}
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    },

    renderVehicleGallery(veiculo) {
        const fotos = veiculo.fotos || {};

        return `
            <div class="vehicle-gallery">
                <div class="vehicle-gallery-title">Antes e Depois</div>
                <div class="vehicle-gallery-photos">
                    <div class="vehicle-gallery-photo ${fotos.antes ? '' : 'empty'}">
                        <span>Antes</span>
                        ${fotos.antes ? `<img src="${this.escapeHTML(fotos.antes)}" alt="Foto antes do veículo">` : `<i class='bx bx-image-alt'></i>`}
                    </div>
                    <div class="vehicle-gallery-photo ${fotos.depois ? '' : 'empty'}">
                        <span>Depois</span>
                        ${fotos.depois ? `<img src="${this.escapeHTML(fotos.depois)}" alt="Foto depois do veículo">` : `<i class='bx bx-image-alt'></i>`}
                    </div>
                </div>
            </div>
        `;
    },

    renderServicosView() {
        const content = document.getElementById('app-content');
        const servicos = this.getFilteredServicos();
        const categorias = ['todos', ...new Set(this.state.servicos.map((item) => item.categoria).filter(Boolean))];

        content.innerHTML = `
            <div class="page-header">
                <div>
                    <h2>Serviços</h2>
                    <p>Monte o catálogo de serviços vendido pela empresa.</p>
                </div>
                <div class="services-header-actions">
                    <button class="btn btn-outline" data-export-services><i class='bx bx-download'></i> Exportar</button>
                    <button class="btn btn-primary" data-open-modal="servico"><i class='bx bx-plus'></i> Novo Serviço</button>
                </div>
            </div>

            <div class="filter-bar">
                <div class="filter-search">
                    <i class='bx bx-search'></i>
                    <input type="text" placeholder="Buscar serviço..." value="${this.escapeHTML(this.state.filters.servicos.busca)}" data-filter="servicos.busca">
                </div>
                <select class="filter-btn" data-filter="servicos.categoria">
                    ${categorias.map((value) => `<option value="${this.escapeHTML(value)}" ${this.state.filters.servicos.categoria === value ? 'selected' : ''}>${this.capitalize(value)}</option>`).join('')}
                </select>
            </div>

            ${servicos.length ? this.renderServicosGrid(servicos) : this.renderEmptyState('Nenhum serviço cadastrado.', 'Use o botão Novo Serviço para configurar serviços, preços e duração.')}
        `;

        document.querySelector('[data-open-modal="servico"]').addEventListener('click', () => this.openServicoModal());
        document.querySelector('[data-export-services]').addEventListener('click', () => this.showToast('Exportação preparada para integração futura.'));
        this.bindFilters();
        this.bindServiceActions();
    },

    renderServicosGrid(servicos) {
        return `
            <div class="services-grid">
                ${servicos.map((servico) => `
                    <div class="service-card border-blue">
                        <div class="service-card-header">
                            <div class="service-icon"><i class='bx bx-wrench'></i></div>
                            <div class="service-actions">
                                <button class="icon-action" data-edit-servico="${servico.id}"><i class='bx bx-edit'></i></button>
                                <button class="icon-action" data-delete-servico="${servico.id}"><i class='bx bx-trash'></i></button>
                            </div>
                        </div>
                        <h3 class="service-title">${this.escapeHTML(servico.nome)}</h3>
                        <div class="service-price-row">
                            <span class="service-price">${this.formatCurrency(Number(servico.valor || 0))}</span>
                            <span class="service-duration"><i class='bx bx-time'></i>${this.escapeHTML(servico.duracao || 'Sem duração')}</span>
                        </div>
                        <p class="service-desc">${this.escapeHTML(servico.descricao || 'Sem descrição cadastrada.')}</p>
                        <div class="service-products-section">
                            <span class="service-products-label">Categoria</span>
                            <div class="service-tags">
                                <span class="service-tag">${this.escapeHTML(servico.categoria || 'Geral')}</span>
                            </div>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    },

    renderEstoqueView() {
        const content = document.getElementById('app-content');
        const estoque = this.state.estoque;

        content.innerHTML = `
            <div class="page-header">
                <div>
                    <h2>Estoque</h2>
                    <p>Controle de produtos e peças.</p>
                </div>
                <div class="services-header-actions">
                    <button class="btn btn-primary" data-open-modal="estoque"><i class='bx bx-plus'></i> Novo Produto</button>
                </div>
            </div>

            <div class="card table-card">
                ${estoque.length ? this.renderEstoqueTable(estoque) : this.renderEmptyState('Nenhum produto cadastrado.', 'Use o botão Novo Produto para registrar o primeiro item.')}
            </div>
        `;

        document.querySelector('[data-open-modal="estoque"]')?.addEventListener('click', () => this.openEstoqueModal());
        if(this.bindEstoqueActions) this.bindEstoqueActions();
    },

    renderEstoqueTable(estoque) {
        return `
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Produto</th>
                            <th>Qtd. Atual</th>
                            <th>Qtd. Mínima</th>
                            <th>Valor Unitário</th>
                            <th class="text-right">Ações</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${estoque.map((item) => `
                            <tr class="${item.qtdAtual <= item.qtdMinima ? 'row-alert' : ''}">
                                <td>${this.escapeHTML(item.nome)}</td>
                                <td>
                                    <span class="status ${item.qtdAtual <= item.qtdMinima ? 'cancelado' : 'concluido'}">
                                        ${this.escapeHTML(item.qtdAtual)}
                                    </span>
                                </td>
                                <td>${this.escapeHTML(item.qtdMinima)}</td>
                                <td>${this.formatCurrency(Number(item.valor || 0))}</td>
                                <td class="text-right">
                                    <button class="icon-action" data-edit-estoque="${item.id}"><i class='bx bx-edit'></i></button>
                                    <button class="icon-action" data-delete-estoque="${item.id}"><i class='bx bx-trash'></i></button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    },

    renderOrdensServicoView() {
        const content = document.getElementById('app-content');
        const ordens = this.getFilteredOS();

        content.innerHTML = `
            <div class="page-header">
                <div>
                    <h2>Ordens de Serviço</h2>
                    <p>Crie e acompanhe as ordens de serviço da operação.</p>
                </div>
                <button class="btn btn-primary" data-open-modal="os"><i class='bx bx-plus'></i> Nova OS</button>
            </div>

            <div class="os-filters-bar">
                <select class="os-select-filter" data-filter="os.status">
                    ${this.renderOptions(['todos', 'aberta', 'em andamento', 'concluída', 'cancelada'], this.state.filters.os.status)}
                </select>
            </div>

            <div class="card table-card">
                ${ordens.length ? this.renderOSTable(ordens) : this.renderEmptyState('Nenhuma ordem de serviço cadastrada.', 'Use o botão Nova OS para registrar uma ordem e vincular cliente, veículo e serviço.')}
            </div>
        `;

        document.querySelector('[data-open-modal="os"]').addEventListener('click', () => this.openOSModal());
        this.bindFilters();
        this.bindOSSummaryActions();
        this.bindOSActions();
    },

    renderOSTable(ordens) {
        return `
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Número</th>
                            <th>Cliente</th>
                            <th>Veículo</th>
                            <th>Serviço</th>
                            <th>Situação</th>
                            <th class="text-right">Valor</th>
                            <th class="text-center">Excluir</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${ordens.map((ordem) => `
                            <tr>
                                <td><span class="os-code os-code-clickable" role="button" data-os-summary="${ordem.id}">${this.escapeHTML(ordem.numero)}</span></td>
                                <td>${this.escapeHTML(this.getClienteName(ordem.clienteId))}</td>
                                <td>${this.escapeHTML(this.getVeiculoName(ordem.veiculoId))}</td>
                                <td>${this.escapeHTML(this.getServicoName(ordem.servicoId))}</td>
                                <td><span class="status ${this.getStatusClass(ordem.status)}">${this.escapeHTML(ordem.status)}</span></td>
                                <td class="value">${this.formatCurrency(Number(ordem.valor || 0))}</td>
                                <td class="text-center"><button class="icon-action" type="button" data-delete-os="${ordem.id}" title="Excluir ordem"><i class='bx bx-trash'></i></button></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    },

    bindOSSummaryActions() {
        document.querySelectorAll('[data-os-summary]').forEach((element) => {
            element.addEventListener('click', (event) => {
                const ordemId = event.currentTarget.dataset.osSummary;
                const ordem = this.state.ordensServico.find((item) => item.id === ordemId);
                if (ordem) {
                    this.openOSResumoModal(ordem);
                }
            });
        });
    },

    bindOSActions() {
        document.querySelectorAll('[data-delete-os]').forEach((button) => {
            button.addEventListener('click', async (event) => {
                event.stopPropagation();
                const ordemId = button.dataset.deleteOs;
                const ordem = this.state.ordensServico.find((item) => item.id === ordemId);
                const confirmarExclusao = window.confirm(`Deseja realmente excluir a ordem ${ordem?.numero || ''}? Essa ação não pode ser desfeita.`);

                if (!confirmarExclusao) {
                    return;
                }

                await DataStore.update((state) => ({
                    ...state,
                    ordensServico: state.ordensServico.filter((item) => item.id !== ordemId),
                    agendamentos: state.agendamentos.filter((item) => item.linkedOsId !== ordemId && item.id !== ordem?.linkedAgendamentoId),
                    financeiro: {
                        ...state.financeiro,
                        receitas: state.financeiro.receitas.filter((item) => !this.isRevenueLinkedToOrder(item, ordem))
                    }
                }));

                this.render();
            });
        });
    },

    openOSResumoModal(ordem) {
        const servicos = (ordem.servicoIds || [])
            .map((id) => this.state.servicos.find((servico) => servico.id === id))
            .filter(Boolean);
        const subtotal = Number(ordem.subtotal || servicos.reduce((acc, servico) => acc + Number(servico.valor || 0), 0));
        const desconto = Number(ordem.desconto || 0);
        const total = Number(ordem.valor || subtotal - desconto);
        const isFinalized = String(ordem.status || '').toLowerCase().includes('concl') || String(ordem.status || '').toLowerCase().includes('final');

        this.openModal('os-summary', `Resumo ${ordem.numero}`, `
            <div class="os-summary-content">
                <div class="summary-row summary-header">
                    <div>
                        <h3>${this.escapeHTML(ordem.numero)}</h3>
                        <p><strong>Situação:</strong> ${this.escapeHTML(ordem.status)}</p>
                    </div>
                    <div class="summary-actions">
                        <button class="btn btn-secondary" type="button" data-close-modal>Fechar</button>
                        ${!isFinalized ? `<button class="btn btn-success" type="button" data-finalize-os>Finalizar OS</button>` : `<button class="btn btn-warning" type="button" data-reopen-os>Reabrir OS</button>`}
                        <button class="btn btn-primary" type="button" data-print-os>Imprimir / Salvar PDF</button>
                    </div>
                </div>

                <div class="summary-grid">
                    <div class="summary-card">
                        <strong>Cliente</strong>
                        <span>${this.escapeHTML(this.getClienteName(ordem.clienteId))}</span>
                    </div>
                    <div class="summary-card">
                        <strong>Veículo</strong>
                        <span>${this.escapeHTML(ordem.veiculoNome || this.getVeiculoName(ordem.veiculoId))}</span>
                    </div>
                    <div class="summary-card">
                        <strong>Previsão</strong>
                        <span>${this.escapeHTML(ordem.previsao || '')}</span>
                    </div>
                    <div class="summary-card">
                        <strong>Data atendimento</strong>
                        <span>${this.escapeHTML(ordem.data || '')} ${this.escapeHTML(ordem.hora || '')}</span>
                    </div>
                </div>

                <div class="summary-section">
                    <strong>Serviços</strong>
                    <ul class="summary-service-list">
                        ${servicos.map((servico) => `
                            <li>${this.escapeHTML(servico.nome)} - ${this.formatCurrency(Number(servico.valor || 0))}</li>
                        `).join('')}
                    </ul>
                </div>

                <div class="summary-financial">
                    <div><span>Subtotal</span><strong>${this.formatCurrency(subtotal)}</strong></div>
                    <div><span>Desconto</span><strong>${this.formatCurrency(desconto)}</strong></div>
                    <div><span>Total</span><strong>${this.formatCurrency(total)}</strong></div>
                </div>

                <div class="summary-section">
                    <strong>Observações</strong>
                    <p>${this.escapeHTML(ordem.observacoes || 'Nenhuma observação registrada.')}</p>
                </div>
                <p class="summary-note">Use o botão de impressão para gerar um PDF ou enviar para a impressora.</p>
            </div>
        `);

        document.querySelector('[data-print-os]')?.addEventListener('click', () => window.print());
        document.querySelector('[data-finalize-os]')?.addEventListener('click', async () => {
            await this.finalizeOrdemServico(ordem);
            this.closeModal();
            await this.navigate('osFinalizadas');
        });
        document.querySelector('[data-reopen-os]')?.addEventListener('click', async () => {
            await this.reopenOrdemServico(ordem);
            this.closeModal();
            await this.navigate('os');
        });
    },

    async finalizeOrdemServico(ordem) {
        await DataStore.update((state) => {
            const ordemFinalizada = {
                ...ordem,
                status: 'concluída',
                concluidaEm: this.todayISO()
            };

            const updatedOrdens = state.ordensServico.map((item) => item.id === ordem.id ? ordemFinalizada : item);
            const updatedAgendamentos = state.agendamentos.map((item) => {
                if (item.linkedOsId === ordem.id || item.id === ordem.linkedAgendamentoId) {
                    return { ...item, status: this.getAgendamentoStatusFromOs('concluída') };
                }
                return item;
            });

            const receitaJaRegistrada = state.financeiro.receitas.some((item) => item.origemId === ordem.id || item.descricao?.includes(ordem.numero));
            const receitas = receitaJaRegistrada ? state.financeiro.receitas : [
                ...state.financeiro.receitas,
                {
                    id: this.createId('rec'),
                    origemId: ordem.id,
                    descricao: `Faturamento ${ordem.numero}`,
                    valor: Number(ordem.valor || 0),
                    data: this.todayISO(),
                    criadoEm: new Date().toISOString()
                }
            ];

            return {
                ...state,
                ordensServico: updatedOrdens,
                agendamentos: updatedAgendamentos,
                financeiro: {
                    ...state.financeiro,
                    receitas
                }
            };
        });
    },

    async reopenOrdemServico(ordem) {
        await DataStore.update((state) => {
            const ordemReaberta = {
                ...ordem,
                status: 'aberta'
            };

            const updatedOrdens = state.ordensServico.map((item) => item.id === ordem.id ? ordemReaberta : item);
            const updatedAgendamentos = state.agendamentos.map((item) => {
                if (item.linkedOsId === ordem.id || item.id === ordem.linkedAgendamentoId) {
                    return { ...item, status: this.getAgendamentoStatusFromOs('aberta') };
                }
                return item;
            });

            return {
                ...state,
                ordensServico: updatedOrdens,
                agendamentos: updatedAgendamentos
            };
        });
    },

    renderOSFinalizadasView() {
        const ordens = this.getFinalizedOS();
        const content = document.getElementById('app-content');

        content.innerHTML = `
            <div class="page-header">
                <div>
                    <h2>Ordens Finalizadas</h2>
                    <p>Veja todas as ordens de serviço concluídas e acompanhe o histórico de atendimento.</p>
                </div>
            </div>

            <div class="card table-card">
                ${ordens.length ? this.renderOSTable(ordens) : this.renderEmptyState('Nenhuma ordem finalizada ainda.', 'Finalize uma OS para que ela apareça nesta tela.')}
            </div>
        `;

        this.bindOSSummaryActions();
        this.bindOSActions();
    },

    renderFinanceiroView() {
        const content = document.getElementById('app-content');
        const receitas = this.getFinanceReceitas();
        const despesas = this.state.financeiro.despesas || [];
        const totalReceitas = this.sumValues(receitas);
        const totalDespesas = this.sumValues(despesas);
        const lucro = totalReceitas - totalDespesas;
        const receitasMes = this.getMonthlyRevenue();
        const despesasMes = this.getMonthlyExpenses();

        content.innerHTML = `
            <div class="page-header">
                <div>
                    <h2>Financeiro</h2>
                    <p>Controle de receitas, despesas e fluxo de caixa da operação.</p>
                </div>
                <div class="services-header-actions">
                    <button class="btn btn-outline" data-finance-type="despesas"><i class='bx bx-minus-circle'></i> Nova Despesa</button>
                    <button class="btn btn-primary" data-finance-type="receitas"><i class='bx bx-plus-circle'></i> Nova Receita</button>
                </div>
            </div>

            <div class="finance-kpi-grid">
                <div class="finance-kpi-card">
                    <div class="finance-kpi-header"><span>Receitas</span><i class='bx bx-trending-up'></i></div>
                    <div class="finance-kpi-value">${this.formatCurrency(totalReceitas)}</div>
                    <div class="finance-kpi-footer kpi-trend-up">${this.formatCurrency(this.sumValues(receitasMes))} neste mês</div>
                </div>
                <div class="finance-kpi-card">
                    <div class="finance-kpi-header"><span>Despesas</span><i class='bx bx-trending-down'></i></div>
                    <div class="finance-kpi-value">${this.formatCurrency(totalDespesas)}</div>
                    <div class="finance-kpi-footer kpi-trend-neutral">${this.formatCurrency(this.sumValues(despesasMes))} neste mês</div>
                </div>
                <div class="finance-kpi-card">
                    <div class="finance-kpi-header"><span>Lucro</span><i class='bx bx-wallet'></i></div>
                    <div class="finance-kpi-value">${this.formatCurrency(lucro)}</div>
                    <div class="finance-kpi-footer ${lucro >= 0 ? 'kpi-trend-up' : 'tx-value-neg'}">Resultado geral</div>
                </div>
            </div>

            <div class="finance-middle-grid">
                <div class="chart-card">
                    <div class="chart-header">
                        <h3>Faturamento Mensal</h3>
                        <span class="kpi-trend-neutral">${this.formatCurrency(this.sumValues(receitasMes))}</span>
                    </div>
                    ${this.renderChart(receitasMes)}
                </div>

                <div class="quick-actions-card">
                    <div class="widget-title">Ações rápidas</div>
                    <div class="quick-actions-grid">
                        <button class="quick-action-btn" data-finance-type="receitas">
                            <i class='bx bx-plus-circle' style="color: var(--success-text);"></i>
                            Nova Receita
                        </button>
                        <button class="quick-action-btn" data-finance-type="despesas">
                            <i class='bx bx-minus-circle' style="color: var(--danger-text);"></i>
                            Nova Despesa
                        </button>
                    </div>
                </div>
            </div>

            <div class="finance-tables-grid">
                <div class="card table-card">
                    <div class="card-header table-card-header">
                        <h3 class="card-title">Receitas Recentes</h3>
                    </div>
                    ${this.renderFinanceTable(receitas, 'Receita', 'receitas')}
                </div>

                <div class="card table-card">
                    <div class="card-header table-card-header">
                        <h3 class="card-title">Despesas Recentes</h3>
                    </div>
                    ${this.renderFinanceTable(despesas, 'Despesa', 'despesas')}
                </div>
            </div>
        `;

        document.querySelectorAll('[data-finance-type]').forEach((button) => {
            button.addEventListener('click', () => this.openFinanceiroModal(button.dataset.financeType));
        });
        this.bindFinanceActions();
    },

    renderFinanceTable(items, fallbackLabel, type) {
        if (!items.length) {
            return this.renderEmptyState(`Nenhuma ${fallbackLabel.toLowerCase()} registrada.`, `Use o botão Nova ${fallbackLabel} para lançar valores no financeiro.`);
        }

        return `
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Descrição</th>
                            <th>Categoria</th>
                            <th>Data</th>
                            <th class="text-right">Valor</th>
                            <th class="text-center">Ações</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${items.slice(-8).reverse().map((item) => `
                            <tr>
                                <td>${this.escapeHTML(item.descricao || fallbackLabel)}</td>
                                <td>${this.escapeHTML(item.categoria || 'Geral')}</td>
                                <td>${this.escapeHTML(item.data || '')}</td>
                                <td class="value">${this.formatCurrency(Number(item.valor || 0))}</td>
                                <td class="text-center">
                                    <button class="icon-action" type="button" data-edit-finance="${item.id}" data-finance-action-type="${type}" title="Editar ${fallbackLabel.toLowerCase()}"><i class='bx bx-edit'></i></button>
                                    <button class="icon-action" type="button" data-delete-finance="${item.id}" data-finance-action-type="${type}" title="Excluir ${fallbackLabel.toLowerCase()}"><i class='bx bx-trash'></i></button>
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    },

    openFinanceiroModal(type = 'receitas', entry = {}) {
        const isReceita = type === 'receitas';
        const title = `${entry.id ? 'Editar' : 'Nova'} ${isReceita ? 'Receita' : 'Despesa'}`;

        this.openModal('financeiro', title, `
            <form class="modal-form" data-form="financeiro">
                <input type="hidden" name="type" value="${this.escapeHTML(type)}">
                <input type="hidden" name="id" value="${this.escapeHTML(entry.id || '')}">
                <label class="form-span-2">Descrição
                    <input name="descricao" required placeholder="${isReceita ? 'Ex.: Pagamento de OS' : 'Ex.: Compra de produtos'}" value="${this.escapeHTML(entry.descricao || '')}">
                </label>
                <label>Categoria
                    <input name="categoria" placeholder="${isReceita ? 'Serviços' : 'Suprimentos'}" value="${this.escapeHTML(entry.categoria || '')}">
                </label>
                <label>Data
                    <input type="date" name="data" required value="${this.escapeHTML(entry.data || this.todayISO())}">
                </label>
                <label>Valor
                    <input type="number" min="0" step="0.01" name="valor" required placeholder="0,00" value="${this.escapeHTML(entry.valor ?? '')}">
                </label>
                <label>Forma de pagamento
                    <select name="formaPagamento">
                        ${this.renderOptions(['pix', 'cartão', 'dinheiro', 'boleto', 'transferência'], entry.formaPagamento || 'pix')}
                    </select>
                </label>
                <div class="modal-actions">
                    <button class="btn btn-outline" type="button" data-close-modal>Cancelar</button>
                    <button class="btn btn-primary" type="submit">Salvar Lançamento</button>
                </div>
            </form>
        `);

        this.bindModalForm('financeiro', async (formData) => {
            const collectionName = formData.get('type');
            const entryId = formData.get('id') || this.createId(collectionName === 'receitas' ? 'rec' : 'des');
            const item = {
                ...entry,
                id: entryId,
                descricao: formData.get('descricao').trim(),
                categoria: formData.get('categoria').trim() || 'Geral',
                data: formData.get('data'),
                valor: Number(formData.get('valor') || 0),
                formaPagamento: formData.get('formaPagamento'),
                criadoEm: entry.criadoEm || new Date().toISOString(),
                atualizadoEm: new Date().toISOString()
            };

            await DataStore.update((state) => {
                const collection = state.financeiro[collectionName] || [];
                const exists = collection.some((currentItem) => currentItem.id === entryId);

                return {
                    ...state,
                    financeiro: {
                        ...state.financeiro,
                        [collectionName]: exists
                            ? collection.map((currentItem) => currentItem.id === entryId ? item : currentItem)
                            : [...collection, item]
                    }
                };
            });

            this.closeModal();
            this.renderFinanceiroView();
        });
    },

    bindFinanceActions() {
        document.querySelectorAll('[data-edit-finance]').forEach((button) => {
            button.addEventListener('click', () => {
                const type = button.dataset.financeActionType;
                const entry = (this.state.financeiro[type] || []).find((item) => item.id === button.dataset.editFinance);

                if (entry) {
                    this.openFinanceiroModal(type, entry);
                }
            });
        });

        document.querySelectorAll('[data-delete-finance]').forEach((button) => {
            button.addEventListener('click', async () => {
                const type = button.dataset.financeActionType;
                const entry = (this.state.financeiro[type] || []).find((item) => item.id === button.dataset.deleteFinance);
                const label = type === 'receitas' ? 'receita' : 'despesa';
                const confirmarExclusao = window.confirm(`Deseja realmente excluir esta ${label}?`);

                if (!confirmarExclusao) {
                    return;
                }

                await DataStore.update((state) => ({
                    ...state,
                    financeiro: {
                        ...state.financeiro,
                        [type]: (state.financeiro[type] || []).filter((item) => item.id !== entry?.id)
                    }
                }));

                this.renderFinanceiroView();
            });
        });
    },

    renderPerfilView() {
        const user = this.state.user;
        const nome = this.escapeHTML(user.nome || 'Nome do usuário');
        const cargo = this.escapeHTML(user.cargo || 'Cargo / Nível de acesso');
        const email = this.escapeHTML(user.email || 'email@empresa.com');
        const telefone = this.escapeHTML(user.telefone || '');
        const twoFactorEnabled = user.twoFactorEnabled ? 'checked' : '';
        const notificacoesEmail = user.notificacoesEmail ? 'checked' : '';
        const notificacoesAgenda = user.notificacoesAgenda ? 'checked' : '';
        const notificacoesWhatsApp = user.notificacoesWhatsApp ? 'checked' : '';

        document.getElementById('app-content').innerHTML = `
            <div class="page-header">
                <div>
                    <h2>Meu Perfil</h2>
                    <p>Atualize seus dados pessoais, segurança e preferências de notificações.</p>
                </div>
            </div>

            <div class="profile-page">
                <div class="profile-banner-card">
                    <div class="profile-avatar-card">
                        <div class="profile-avatar" aria-label="Avatar do usuário">
                            <i class='bx bx-user'></i>
                            <button class="avatar-upload-btn" type="button" title="Alterar Foto"><i class='bx bx-camera'></i></button>
                        </div>
                        <div class="profile-banner-info">
                            <h3>${nome}</h3>
                            <span class="profile-badge">${cargo}</span>
                            <p>${email}</p>
                        </div>
                    </div>
                </div>

                <div class="profile-grid">
                    <div class="profile-card profile-card-wide">
                        <div class="profile-card-title">Dados Pessoais</div>
                        <form id="perfil-form">
                            <div class="profile-field-row">
                                <label>Nome Completo
                                    <input type="text" name="nome" value="${this.escapeHTML(user.nome)}" placeholder="Nome completo">
                                </label>
                                <label>E-mail principal
                                    <input type="email" name="email" value="${this.escapeHTML(user.email)}" placeholder="email@empresa.com">
                                    <small class="form-note">Alterar e-mail pode exigir verificação adicional por segurança.</small>
                                </label>
                            </div>
                            <label>Telefone / WhatsApp
                                <input type="tel" name="telefone" value="${telefone}" placeholder="(00) 00000-0000">
                            </label>
                            <div class="form-actions profile-form-actions">
                                <button class="btn btn-primary" type="submit">Salvar Alterações</button>
                            </div>
                        </form>
                    </div>

                    <div class="profile-card">
                        <div class="profile-card-title">Segurança</div>
                        <form id="security-form">
                            <label>Senha Atual
                                <input type="password" name="senhaAtual" placeholder="Senha atual">
                            </label>
                            <label>Nova Senha
                                <input type="password" id="nova-senha" name="novaSenha" placeholder="Nova senha">
                            </label>
                            <label>Confirmar Nova Senha
                                <input type="password" id="confirmar-senha" name="confirmarSenha" placeholder="Confirmar nova senha">
                            </label>
                            <div class="password-strength-row">
                                <div class="password-strength-label">Força da senha</div>
                                <div class="password-strength-bar" id="password-strength-bar"></div>
                                <span id="password-strength-text">Insira uma senha</span>
                            </div>
                            <label class="toggle-switch">
                                <span>Autenticação em Dois Fatores (2FA)</span>
                                <input type="checkbox" name="twoFactorEnabled" ${twoFactorEnabled}>
                            </label>
                        </form>
                    </div>

                    <div class="profile-card profile-card-wide">
                        <div class="profile-card-title">Preferências e Notificações</div>
                        <div class="toggle-list">
                            <label class="toggle-switch">
                                <span>Notificações por E-mail</span>
                                <input type="checkbox" name="notificacoesEmail" ${notificacoesEmail}>
                            </label>
                            <label class="toggle-switch">
                                <span>Alertas de Agenda</span>
                                <input type="checkbox" name="notificacoesAgenda" ${notificacoesAgenda}>
                            </label>
                            <label class="toggle-switch">
                                <span>Notificações via WhatsApp</span>
                                <input type="checkbox" name="notificacoesWhatsApp" ${notificacoesWhatsApp}>
                            </label>
                        </div>
                    </div>
                </div>
            </div>
        `;

        this.bindPerfilEvents();
        this.bindTargetLinks();
    },

    bindPerfilEvents() {
        const perfilForm = document.getElementById('perfil-form');
        const securityForm = document.getElementById('security-form');
        const passwordInput = document.getElementById('nova-senha');
        const strengthBar = document.getElementById('password-strength-bar');
        const strengthText = document.getElementById('password-strength-text');

        const updateStrength = (value) => {
            const scoreIndex = Math.min(2, Math.max(0, Math.floor((value.length || 0) / 6)));
            const score = ['weak', 'medium', 'strong'][scoreIndex];
            const label = value.length === 0 ? 'Insira uma senha' : score === 'weak' ? 'Fraca' : score === 'medium' ? 'Média' : 'Forte';

            if (strengthBar) {
                strengthBar.className = 'password-strength-bar';
                if (value.length > 0) strengthBar.classList.add(score);
            }
            if (strengthText) strengthText.textContent = label;
        };

        passwordInput?.addEventListener('input', (event) => updateStrength(event.currentTarget.value));

        perfilForm?.addEventListener('submit', async (event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);

            await DataStore.update((state) => ({
                ...state,
                user: {
                    ...state.user,
                    nome: formData.get('nome').trim(),
                    email: formData.get('email').trim(),
                    telefone: formData.get('telefone').trim()
                }
            }));

            this.renderPerfilView();
        });

        securityForm?.addEventListener('change', async (event) => {
            if (event.target.name === 'twoFactorEnabled') {
                const enabled = event.target.checked;
                await DataStore.update((state) => ({
                    ...state,
                    user: {
                        ...state.user,
                        twoFactorEnabled: enabled
                    }
                }));
            }
        });
    },

    updateSidebarProfileAvatar() {
        const avatar = document.getElementById('sidebar-profile-avatar');
        const photoUrl = this.state.user.photo;
        if (!avatar) return;

        if (photoUrl) {
            avatar.innerHTML = `<img src="${this.escapeHTML(photoUrl)}" alt="Foto do usuário">`;
        } else {
            avatar.innerHTML = `<i class='bx bx-user'></i>`;
        }
    },

    updateSidebarCompanyName() {
        const companyName = this.state.empresa.nome || 'Auto Estética';
        const sidebarCompanyName = document.getElementById('sidebar-company-name');
        const sidebarBrandName = document.getElementById('sidebar-brand-name');

        if (sidebarCompanyName) {
            sidebarCompanyName.textContent = companyName;
        }

        if (sidebarBrandName) {
            sidebarBrandName.textContent = companyName;
        }
    },

    bindHeaderMenu() {
        const menuToggle = document.getElementById('header-menu-toggle');
        const headerMenu = document.getElementById('header-menu');
        const userName = document.getElementById('menu-user-name');
        const userRole = document.getElementById('menu-user-role');
        const userEmail = document.getElementById('menu-user-email');

        if (userName) userName.textContent = this.state.user.nome || 'Usuário';
        if (userRole) userRole.textContent = this.state.user.cargo || 'Cargo';
        if (userEmail) {
            userEmail.textContent = this.state.user.email || 'email@empresa.com';
            userEmail.href = `mailto:${this.state.user.email || 'email@empresa.com'}`;
        }

        if (!menuToggle || !headerMenu) return;

        menuToggle.addEventListener('click', (event) => {
            event.stopPropagation();
            headerMenu.classList.toggle('header-menu-open');
            headerMenu.setAttribute('aria-hidden', String(!headerMenu.classList.contains('header-menu-open')));
        });

        document.addEventListener('click', (event) => {
            if (!headerMenu.contains(event.target) && !menuToggle.contains(event.target)) {
                headerMenu.classList.remove('header-menu-open');
                headerMenu.setAttribute('aria-hidden', 'true');
            }
        });

        document.getElementById('header-logout-btn')?.addEventListener('click', async () => {
            await this.handleLogout();
            headerMenu.classList.remove('header-menu-open');
        });
    },

    async handleLogout() {
        await DataStore.update((state) => ({
            ...state,
            auth: {
                isAuthenticated: false,
                lastError: ''
            }
        }));
        document.body.classList.add('login-active');
        document.getElementById('login-page').hidden = false;
        this.render();
    },

    renderPlaceholder(title, text = 'Área preparada para receber cadastro, listagem e integração com banco de dados.') {
        document.getElementById('app-content').innerHTML = `
            <div class="placeholder-view">
                <i class='bx bx-wrench'></i>
                <h2>${title}</h2>
                <p>${text}</p>
                <button class="btn btn-outline" data-target-view="dashboard">Voltar ao Painel</button>
            </div>
        `;
        this.bindTargetLinks();
    },

    openClienteModal(cliente = {}) {
        this.openModal('cliente', cliente.id ? 'Editar Cliente' : 'Novo Cliente', `
            <form class="modal-form" data-form="cliente">
                <input type="hidden" name="id" value="${this.escapeHTML(cliente.id || '')}">
                <label>Nome completo<input name="nome" required value="${this.escapeHTML(cliente.nome || '')}" placeholder="Nome do cliente"></label>
                <label>Telefone<input name="telefone" value="${this.escapeHTML(cliente.telefone || '')}" placeholder="(00) 00000-0000"></label>
                <label>E-mail<input type="email" name="email" value="${this.escapeHTML(cliente.email || '')}" placeholder="cliente@email.com"></label>
                <label>Situação
                    <select name="status">
                        ${this.renderOptions(['ativo', 'inativo'], cliente.status || 'ativo')}
                    </select>
                </label>
                <label class="form-span-2">Observações<textarea name="observacoes" placeholder="Informações importantes">${this.escapeHTML(cliente.observacoes || '')}</textarea></label>
                <div class="modal-actions">
                    <button class="btn btn-outline" type="button" data-close-modal>Cancelar</button>
                    <button class="btn btn-primary" type="submit">Salvar Cliente</button>
                </div>
            </form>
        `);

        this.bindModalForm('cliente', async (formData) => {
            await this.upsertCollectionItem('clientes', {
                id: formData.get('id') || this.createId('cli'),
                nome: formData.get('nome').trim(),
                telefone: formData.get('telefone').trim(),
                email: formData.get('email').trim(),
                status: formData.get('status'),
                observacoes: formData.get('observacoes').trim(),
                criadoEm: new Date().toISOString()
            });
            this.closeModal();
            this.renderClientesView();
        });
    },

    openVeiculoModal(veiculo = {}) {
        const fotosIniciais = veiculo.fotos || {};

        this.openModal('veiculo', veiculo.id ? 'Editar Veículo' : 'Novo Veículo', `
            <form class="modal-form" data-form="veiculo">
                <input type="hidden" name="id" value="${this.escapeHTML(veiculo.id || '')}">
                <label>Cliente
                    <select name="clienteId">
                        <option value="">Selecione</option>
                        ${this.state.clientes.map((cliente) => `<option value="${cliente.id}" ${veiculo.clienteId === cliente.id ? 'selected' : ''}>${this.escapeHTML(cliente.nome)}</option>`).join('')}
                    </select>
                </label>
                <label>Placa<input name="placa" required value="${this.escapeHTML(veiculo.placa || '')}" placeholder="ABC-1D23"></label>
                <label>Marca<input name="marca" value="${this.escapeHTML(veiculo.marca || '')}" placeholder="Marca"></label>
                <label>Modelo<input name="modelo" value="${this.escapeHTML(veiculo.modelo || '')}" placeholder="Modelo"></label>
                <label>Ano<input name="ano" value="${this.escapeHTML(veiculo.ano || '')}" placeholder="2026"></label>
                <label>Situação
                    <select name="status">
                        ${this.renderOptions(['disponível', 'em serviço', 'aguardando peças'], veiculo.status || 'disponível')}
                    </select>
                </label>
                <div class="form-span-2 vehicle-photo-section">
                    <div class="vehicle-gallery-title">Galeria Antes e Depois</div>
                    <p class="vehicle-photo-help">Registre o estado inicial e o resultado final do veículo para facilitar a vistoria e o acompanhamento.</p>
                    <div class="vehicle-photo-grid">
                        <label class="vehicle-photo-field">
                            <span>Foto Antes</span>
                            <label class="upload-btn" for="fotoAntes"><i class='bx bx-upload'></i> Selecionar fotos</label>
                            <input id="fotoAntes" type="file" name="fotoAntes" accept="image/*" multiple>
                            <div class="vehicle-photo-preview" data-photo-preview="antes">
                                ${fotosIniciais.antes ? `<img src="${this.escapeHTML(fotosIniciais.antes)}" alt="Foto antes">` : `<div class="vehicle-photo-placeholder"><i class='bx bx-image-alt'></i><small>Adicionar foto inicial</small></div>`}
                            </div>
                        </label>
                        <label class="vehicle-photo-field">
                            <span>Foto Depois</span>
                            <label class="upload-btn" for="fotoDepois"><i class='bx bx-upload'></i> Selecionar fotos</label>
                            <input id="fotoDepois" type="file" name="fotoDepois" accept="image/*" multiple>
                            <div class="vehicle-photo-preview" data-photo-preview="depois">
                                ${fotosIniciais.depois ? `<img src="${this.escapeHTML(fotosIniciais.depois)}" alt="Foto depois">` : `<div class="vehicle-photo-placeholder"><i class='bx bx-image-alt'></i><small>Adicionar foto final</small></div>`}
                            </div>
                        </label>
                    </div>
                </div>
                <div class="modal-actions">
                    <button class="btn btn-outline" type="button" data-close-modal>Cancelar</button>
                    <button class="btn btn-primary" type="submit">Salvar Veículo</button>
                </div>
            </form>
        `);

        const photosState = {
            antes: fotosIniciais.antes || '',
            depois: fotosIniciais.depois || ''
        };

        const readImageAsDataUrl = (file) => new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
        });

        const updatePhotoPreview = async (type, input) => {
            const files = Array.from(input.files || []);
            if (!files.length) {
                return;
            }

            const preview = document.querySelector(`[data-photo-preview="${type}"]`);
            if (!preview) {
                return;
            }

            const dataUrls = await Promise.all(files.map((file) => readImageAsDataUrl(file)));
            const firstImage = dataUrls[0];
            photosState[type] = firstImage;
            preview.innerHTML = dataUrls.length > 1
                ? `<div class="vehicle-photo-multiple">${dataUrls.map((dataUrl) => `<img src="${this.escapeHTML(dataUrl)}" alt="Preview ${type}">`).join('')}</div>`
                : `<img src="${this.escapeHTML(firstImage)}" alt="Preview ${type}">`;
        };

        document.querySelector('input[name="fotoAntes"]')?.addEventListener('change', (event) => {
            updatePhotoPreview('antes', event.currentTarget);
        });

        document.querySelector('input[name="fotoDepois"]')?.addEventListener('change', (event) => {
            updatePhotoPreview('depois', event.currentTarget);
        });

        this.bindModalForm('veiculo', async (formData) => {
            await this.upsertCollectionItem('veiculos', {
                id: formData.get('id') || this.createId('vei'),
                clienteId: formData.get('clienteId'),
                placa: formData.get('placa').trim().toUpperCase(),
                marca: formData.get('marca').trim(),
                modelo: formData.get('modelo').trim(),
                ano: formData.get('ano').trim(),
                status: formData.get('status'),
                fotos: {
                    antes: photosState.antes,
                    depois: photosState.depois
                },
                criadoEm: new Date().toISOString()
            });
            this.closeModal();
            this.renderVeiculosView();
        });
    },

    openServicoModal(servico = {}) {
        this.openModal('servico', servico.id ? 'Editar Serviço' : 'Novo Serviço', `
            <form class="modal-form" data-form="servico">
                <input type="hidden" name="id" value="${this.escapeHTML(servico.id || '')}">
                <label>Nome do serviço<input name="nome" required value="${this.escapeHTML(servico.nome || '')}" placeholder="Ex.: Polimento técnico"></label>
                <label>Categoria<input name="categoria" value="${this.escapeHTML(servico.categoria || '')}" placeholder="Ex.: Estética"></label>
                <label>Valor<input type="number" min="0" step="0.01" name="valor" value="${this.escapeHTML(servico.valor || '')}" placeholder="0,00"></label>
                <label>Duração<input name="duracao" value="${this.escapeHTML(servico.duracao || '')}" placeholder="Ex.: 2h"></label>
                <label class="form-span-2">Descrição<textarea name="descricao" placeholder="Descrição do serviço">${this.escapeHTML(servico.descricao || '')}</textarea></label>
                <div class="modal-actions">
                    <button class="btn btn-outline" type="button" data-close-modal>Cancelar</button>
                    <button class="btn btn-primary" type="submit">Salvar Serviço</button>
                </div>
            </form>
        `);

        this.bindModalForm('servico', async (formData) => {
            await this.upsertCollectionItem('servicos', {
                id: formData.get('id') || this.createId('srv'),
                nome: formData.get('nome').trim(),
                categoria: formData.get('categoria').trim() || 'Geral',
                valor: Number(formData.get('valor') || 0),
                duracao: formData.get('duracao').trim(),
                descricao: formData.get('descricao').trim(),
                criadoEm: new Date().toISOString()
            });
            this.closeModal();
            this.renderServicosView();
        });
    },

    openEstoqueModal(produto = {}) {
        this.openModal('estoque', produto.id ? 'Editar Produto' : 'Novo Produto', `
            <form class="modal-form" data-form="estoque">
                <input type="hidden" name="id" value="${this.escapeHTML(produto.id || '')}">
                <label>Nome do Produto<input name="nome" required value="${this.escapeHTML(produto.nome || '')}" placeholder="Ex.: Cera Automotiva"></label>
                <label>Quantidade Atual<input type="number" min="0" name="qtdAtual" required value="${this.escapeHTML(produto.qtdAtual ?? '')}" placeholder="Ex.: 10"></label>
                <label>Quantidade Mínima<input type="number" min="0" name="qtdMinima" required value="${this.escapeHTML(produto.qtdMinima ?? '')}" placeholder="Ex.: 2"></label>
                <label>Valor Unitário<input type="number" min="0" step="0.01" name="valor" value="${this.escapeHTML(produto.valor || '')}" placeholder="0,00"></label>
                <div class="modal-actions">
                    <button class="btn btn-outline" type="button" data-close-modal>Cancelar</button>
                    <button class="btn btn-primary" type="submit">Salvar Produto</button>
                </div>
            </form>
        `);

        this.bindModalForm('estoque', async (formData) => {
            await this.upsertCollectionItem('estoque', {
                id: formData.get('id') || this.createId('est'),
                nome: formData.get('nome').trim(),
                qtdAtual: Number(formData.get('qtdAtual') || 0),
                qtdMinima: Number(formData.get('qtdMinima') || 0),
                valor: Number(formData.get('valor') || 0),
                criadoEm: new Date().toISOString()
            });
            this.closeModal();
            this.renderEstoqueView();
        });
    },

    getOsStatusFromAgendamento(status = '') {
        const normalized = String(status).toLowerCase();

        if (normalized.includes('final')) return 'concluída';
        if (normalized.includes('cancel')) return 'cancelada';
        if (normalized.includes('exec') || normalized.includes('andamento') || normalized.includes('confirm')) return 'em andamento';

        return 'aberta';
    },

    getAgendamentoStatusFromOs(status = '') {
        const normalized = String(status).toLowerCase();

        if (normalized.includes('concl')) return 'Finalizado';
        if (normalized.includes('cancel')) return 'Cancelado';
        if (normalized.includes('andam') || normalized.includes('exec')) return 'Em execução';

        return 'Agendado';
    },

    findClienteByName(nome = '') {
        const normalized = String(nome || '').trim().toLowerCase();
        return this.state.clientes.find((cliente) => String(cliente.nome || '').trim().toLowerCase() === normalized);
    },

    findVeiculoByReference(text = '') {
        const normalized = String(text || '').trim().toLowerCase();

        return this.state.veiculos.find((veiculo) => {
            const placa = String(veiculo.placa || '').trim().toLowerCase();
            const modelo = `${veiculo.marca || ''} ${veiculo.modelo || ''}`.trim().toLowerCase();

            return placa === normalized || modelo === normalized || `${placa} ${modelo}`.includes(normalized);
        });
    },

    findServicoByName(nome = '') {
        const normalized = String(nome || '').trim().toLowerCase();
        return this.state.servicos.find((servico) => String(servico.nome || '').trim().toLowerCase() === normalized);
    },

    openAgendamentoModal(agendamento = {}) {
        const isEditing = Boolean(agendamento.id);

        this.openModal('agendamento', isEditing ? 'Editar Agendamento' : 'Novo Agendamento', `
            <form class="modal-form" data-form="agendamento">
                <input type="hidden" name="id" value="${this.escapeHTML(agendamento.id || '')}">
                <label>Cliente<input name="cliente" required value="${this.escapeHTML(agendamento.cliente || '')}" placeholder="Nome do cliente"></label>
                <label>Veículo<input name="veiculo" value="${this.escapeHTML(agendamento.veiculo || '')}" placeholder="Placa ou modelo"></label>
                <label>Serviço
                    <select name="servico">
                        <option value="">Selecione</option>
                        ${this.state.servicos.map((servico) => `<option value="${this.escapeHTML(servico.nome)}" ${agendamento.servico === servico.nome ? 'selected' : ''}>${this.escapeHTML(servico.nome)}</option>`).join('')}
                    </select>
                </label>
                <label>Data<input type="date" name="data" required value="${this.escapeHTML(agendamento.data || this.state.selectedDate)}"></label>
                <label>Hora<input type="time" name="hora" required value="${this.escapeHTML(agendamento.hora || '08:00')}"></label>
                <label>Situação
                    <select name="status">
                        ${this.renderOptions(['Agendado', 'Confirmado', 'Em execução', 'Finalizado', 'Cancelado'], agendamento.status || 'Agendado')}
                    </select>
                </label>
                <div class="modal-actions">
                    ${isEditing ? `<button class="btn btn-outline" type="button" data-delete-agendamento="${this.escapeHTML(agendamento.id)}">Excluir Agendamento</button>` : ''}
                    <button class="btn btn-outline" type="button" data-close-modal>Cancelar</button>
                    <button class="btn btn-primary" type="submit">Salvar Agendamento</button>
                </div>
            </form>
        `);

        const deleteButton = document.querySelector('[data-delete-agendamento]');
        deleteButton?.addEventListener('click', async () => {
            const confirmarExclusao = window.confirm('Deseja realmente excluir este agendamento?');

            if (!confirmarExclusao) {
                return;
            }

            await DataStore.update((state) => {
                const linkedOrder = state.ordensServico.find((item) => item.id === agendamento.linkedOsId || item.linkedAgendamentoId === agendamento.id);

                return {
                    ...state,
                    agendamentos: state.agendamentos.filter((item) => item.id !== agendamento.id),
                    ordensServico: state.ordensServico.filter((item) => item.id !== agendamento.linkedOsId && item.linkedAgendamentoId !== agendamento.id),
                    financeiro: {
                        ...state.financeiro,
                        receitas: state.financeiro.receitas.filter((item) => !this.isRevenueLinkedToOrder(item, linkedOrder))
                    }
                };
            });
            this.closeModal();
            this.render();
        });

        this.bindModalForm('agendamento', async (formData) => {
            const agendamentoId = formData.get('id') || this.createId('age');
            const cliente = formData.get('cliente').trim();
            const veiculo = formData.get('veiculo').trim();
            const servico = formData.get('servico') || 'Serviço não informado';
            const agendamentoPayload = {
                id: agendamentoId,
                cliente,
                veiculo,
                servico,
                data: formData.get('data'),
                hora: formData.get('hora'),
                status: formData.get('status'),
                criadoEm: new Date().toISOString()
            };

            await DataStore.update((state) => {
                const existingAgendamento = state.agendamentos.find((item) => item.id === agendamentoId);
                const clienteEncontrado = this.findClienteByName(cliente);
                const veiculoEncontrado = this.findVeiculoByReference(veiculo);
                const servicoEncontrado = this.findServicoByName(servico);
                const linkedOsId = existingAgendamento?.linkedOsId || this.createId('os');
                const existingOrdem = state.ordensServico.find((item) => item.id === linkedOsId || item.linkedAgendamentoId === agendamentoId);

                const nextAgendamento = {
                    ...(existingAgendamento || {}),
                    ...agendamentoPayload,
                    clienteId: clienteEncontrado?.id || existingAgendamento?.clienteId || existingOrdem?.clienteId || '',
                    veiculoId: veiculoEncontrado?.id || existingAgendamento?.veiculoId || existingOrdem?.veiculoId || '',
                    servicoId: servicoEncontrado?.id || existingAgendamento?.servicoId || existingOrdem?.servicoId || '',
                    valor: Number(servicoEncontrado?.valor || existingAgendamento?.valor || existingOrdem?.valor || 0),
                    linkedOsId
                };

                const nextOrdem = {
                    id: existingOrdem?.id || linkedOsId,
                    numero: existingOrdem?.numero || `OS-${String(state.ordensServico.length + 1).padStart(4, '0')}`,
                    clienteId: clienteEncontrado?.id || existingOrdem?.clienteId || nextAgendamento.clienteId || '',
                    veiculoId: veiculoEncontrado?.id || existingOrdem?.veiculoId || nextAgendamento.veiculoId || '',
                    servicoId: servicoEncontrado?.id || existingOrdem?.servicoId || nextAgendamento.servicoId || '',
                    status: this.getOsStatusFromAgendamento(nextAgendamento.status),
                    valor: Number(nextAgendamento.valor || existingOrdem?.valor || 0),
                    previsao: nextAgendamento.data || existingOrdem?.previsao || this.todayISO(),
                    observacoes: existingOrdem?.observacoes || `Agendamento vinculado: ${nextAgendamento.servico}`,
                    data: nextAgendamento.data || existingOrdem?.data || this.todayISO(),
                    hora: nextAgendamento.hora || existingOrdem?.hora || '08:00',
                    linkedAgendamentoId: nextAgendamento.id,
                    criadoEm: existingOrdem?.criadoEm || new Date().toISOString()
                };

                return {
                    ...state,
                    agendamentos: existingAgendamento
                        ? state.agendamentos.map((item) => item.id === agendamentoId ? nextAgendamento : item)
                        : [...state.agendamentos, nextAgendamento],
                    ordensServico: existingOrdem
                        ? state.ordensServico.map((item) => item.id === existingOrdem.id ? nextOrdem : item)
                        : [...state.ordensServico, nextOrdem]
                };
            });

            this.closeModal();
            this.render();
        });
    },

    openOSModal(osData = {}) {
        const consumidorFinal = this.state.clientes.find((cliente) => cliente.nome === 'Consumidor Final');
        const clienteId = consumidorFinal?.id || 'consumidor-final';

        this.openModal('os', 'Nova Ordem de Serviço', `
            <form class="modal-form" data-form="os">
                <label>Cliente
                    <select name="clienteId" required>
                        <option value="${this.escapeHTML(clienteId)}">Consumidor Final</option>
                        ${this.state.clientes
                            .filter((cliente) => cliente.nome !== 'Consumidor Final')
                            .map((cliente) => `<option value="${cliente.id}" ${cliente.id === clienteId ? 'selected' : ''}>${this.escapeHTML(cliente.nome)}</option>`)
                            .join('')}
                    </select>
                </label>
                <label>Veículo
                    <input type="text" name="veiculoNome" value="${this.escapeHTML(osData.veiculoNome || '')}" placeholder="Digite o nome do veículo">
                </label>
                <div class="form-span-2 service-selection-block">
                    <span class="service-selection-label">Serviços</span>
                    <div class="service-list">
                        ${this.state.servicos.map((servico) => `
                            <label class="service-item" data-service-id="${servico.id}" data-service-value="${servico.valor || 0}">
                                <input type="checkbox" name="servicoIds" value="${servico.id}" data-value="${servico.valor || 0}">
                                <div class="service-item-marker"><i class='bx bx-check'></i></div>
                                <div>
                                    <div class="service-item-title">${this.escapeHTML(servico.nome)}</div>
                                    <div class="service-item-meta">${this.formatCurrency(Number(servico.valor || 0))}</div>
                                </div>
                            </label>
                        `).join('')}
                    </div>
                </div>
                <label>Situação
                    <select name="status">
                        ${this.renderOptions(['aberta', 'em andamento', 'concluída', 'cancelada'], 'aberta')}
                    </select>
                </label>
                <label>Desconto
                    <input type="number" min="0" step="0.01" name="descontoValor" placeholder="0,00">
                </label>
                <label>Tipo de desconto
                    <select name="tipoDesconto">
                        <option value="valor">Valor</option>
                        <option value="porcentagem">Porcentagem</option>
                    </select>
                </label>
                <label>Subtotal<input type="text" name="subtotal" value="R$ 0,00" readonly></label>
                <label>Total<input type="text" name="valor" value="R$ 0,00" readonly></label>
                <label>Previsão<input type="date" name="previsao" value="${this.todayISO()}"></label>
                <label>Data do atendimento<input type="date" name="data" value="${this.todayISO()}"></label>
                <label>Hora<input type="time" name="hora" value="08:00"></label>
                <label class="form-span-2">Observações<textarea name="observacoes" placeholder="Descrição do atendimento"></textarea></label>
                <div class="modal-actions">
                    <button class="btn btn-outline" type="button" data-close-modal>Cancelar</button>
                    <button class="btn btn-primary" type="submit">Salvar OS</button>
                </div>
            </form>
        `);

        const form = document.querySelector('[data-form="os"]');
        const subtotalInput = form?.querySelector('input[name="subtotal"]');
        const valorInput = form?.querySelector('input[name="valor"]');
        const descontoInput = form?.querySelector('input[name="descontoValor"]');
        const tipoDescontoSelect = form?.querySelector('select[name="tipoDesconto"]');
        const servicoCheckboxes = Array.from(form?.querySelectorAll('input[name="servicoIds"]') || []);

        const atualizarTotais = () => {
            const selectedValues = servicoCheckboxes
                .filter((checkbox) => checkbox.checked)
                .map((checkbox) => Number(checkbox.dataset.value || 0));
            const subtotal = selectedValues.reduce((acc, value) => acc + value, 0);
            const desconto = Number(descontoInput?.value || 0);
            const tipoDesconto = tipoDescontoSelect?.value || 'valor';
            const descontoAplicado = tipoDesconto === 'porcentagem' ? subtotal * (desconto / 100) : desconto;
            const total = Math.max(subtotal - descontoAplicado, 0);

            if (subtotalInput) subtotalInput.value = this.formatCurrency(subtotal);
            if (valorInput) valorInput.value = this.formatCurrency(total);
        };

        servicoCheckboxes.forEach((checkbox) => {
            checkbox.addEventListener('change', (event) => {
                const serviceItem = event.currentTarget.closest('.service-item');
                serviceItem?.classList.toggle('selected', event.currentTarget.checked);
                atualizarTotais();
            });
        });

        descontoInput?.addEventListener('input', atualizarTotais);
        tipoDescontoSelect?.addEventListener('change', atualizarTotais);
        atualizarTotais();

        this.bindModalForm('os', async (formData) => {
            const ordemId = formData.get('id') || this.createId('os');
            const servicoIds = Array.from(formData.getAll('servicoIds'));
            const servicosSelecionados = servicoIds.map((id) => this.state.servicos.find((servico) => servico.id === id)).filter(Boolean);
            const subtotal = servicosSelecionados.reduce((acc, servico) => acc + Number(servico.valor || 0), 0);
            const desconto = Number(formData.get('descontoValor') || 0);
            const tipoDesconto = formData.get('tipoDesconto') || 'valor';
            const descontoAplicado = tipoDesconto === 'porcentagem' ? subtotal * (desconto / 100) : desconto;
            const total = Math.max(subtotal - descontoAplicado, 0);
            const ordemPayload = {
                id: ordemId,
                numero: formData.get('id') ? '' : `OS-${String(this.state.ordensServico.length + 1).padStart(4, '0')}`,
                clienteId: formData.get('clienteId') || clienteId,
                veiculoId: '',
                veiculoNome: formData.get('veiculoNome').trim(),
                servicoId: servicoIds[0] || '',
                servicoIds,
                status: formData.get('status'),
                valor: Number(total || 0),
                subtotal: Number(subtotal || 0),
                desconto: Number(descontoAplicado || 0),
                tipoDesconto,
                previsao: formData.get('previsao') || this.todayISO(),
                data: formData.get('data') || formData.get('previsao') || this.todayISO(),
                hora: formData.get('hora') || '08:00',
                observacoes: formData.get('observacoes').trim(),
                criadoEm: new Date().toISOString()
            };

            await DataStore.update((state) => {
                const existingOrdem = state.ordensServico.find((item) => item.id === ordemId);
                const clienteName = this.getClienteName(ordemPayload.clienteId);
                const existingAgendamento = state.agendamentos.find((item) => item.id === existingOrdem?.agendamentoId || item.linkedOsId === ordemId);
                const agendamentoId = existingAgendamento?.id || existingOrdem?.agendamentoId || this.createId('age');
                const servicoText = servicosSelecionados.map((servico) => servico.nome).join(', ') || existingAgendamento?.servico || 'Serviço não informado';

                const nextOrdem = {
                    ...(existingOrdem || {}),
                    ...ordemPayload,
                    numero: existingOrdem?.numero || ordemPayload.numero,
                    agendamentoId,
                    linkedAgendamentoId: agendamentoId,
                    data: ordemPayload.data,
                    hora: ordemPayload.hora,
                    status: ordemPayload.status,
                    criadoEm: existingOrdem?.criadoEm || new Date().toISOString()
                };

                const nextAgendamento = {
                    ...(existingAgendamento || {}),
                    id: agendamentoId,
                    cliente: clienteName || existingAgendamento?.cliente || 'Cliente não informado',
                    veiculo: ordemPayload.veiculoNome || existingAgendamento?.veiculo || '',
                    servico: servicoText,
                    data: nextOrdem.data || existingAgendamento?.data || this.todayISO(),
                    hora: nextOrdem.hora || existingAgendamento?.hora || '08:00',
                    status: this.getAgendamentoStatusFromOs(nextOrdem.status),
                    clienteId: ordemPayload.clienteId || existingAgendamento?.clienteId || '',
                    veiculoId: ordemPayload.veiculoId || existingAgendamento?.veiculoId || '',
                    servicoId: ordemPayload.servicoId || existingAgendamento?.servicoId || servicoIds[0] || '',
                    valor: Number(ordemPayload.valor || existingAgendamento?.valor || 0),
                    linkedOsId: ordemId,
                    criadoEm: existingAgendamento?.criadoEm || new Date().toISOString()
                };

                return {
                    ...state,
                    ordensServico: existingOrdem
                        ? state.ordensServico.map((item) => item.id === ordemId ? nextOrdem : item)
                        : [...state.ordensServico, nextOrdem],
                    agendamentos: existingAgendamento
                        ? state.agendamentos.map((item) => item.id === agendamentoId ? nextAgendamento : item)
                        : [...state.agendamentos, nextAgendamento]
                };
            });

            this.closeModal();
            this.render();
        });
    },

    openModal(type, title, body) {
        this.closeModal();

        document.body.insertAdjacentHTML('beforeend', `
            <div class="modal-backdrop" data-modal="${type}">
                <div class="modal-panel" role="dialog" aria-modal="true" aria-labelledby="modal-title">
                    <div class="modal-header">
                        <h3 id="modal-title">${title}</h3>
                        <button class="icon-btn" type="button" data-close-modal><i class='bx bx-x'></i></button>
                    </div>
                    ${body}
                </div>
            </div>
        `);

        document.querySelectorAll('[data-close-modal]').forEach((button) => {
            button.addEventListener('click', () => this.closeModal());
        });

        document.querySelector('.modal-backdrop').addEventListener('click', (event) => {
            if (event.target.classList.contains('modal-backdrop')) {
                this.closeModal();
            }
        });
    },

    closeModal() {
        document.querySelector('.modal-backdrop')?.remove();
    },

    bindModalForm(formName, handler) {
        document.querySelector(`[data-form="${formName}"]`).addEventListener('submit', async (event) => {
            event.preventDefault();
            await handler(new FormData(event.currentTarget));
        });
    },

    async upsertCollectionItem(collectionName, item) {
        await DataStore.update((state) => {
            const collection = state[collectionName] || [];
            const exists = collection.some((currentItem) => currentItem.id === item.id);

            return {
                ...state,
                [collectionName]: exists
                    ? collection.map((currentItem) => currentItem.id === item.id ? { ...currentItem, ...item } : currentItem)
                    : [...collection, item]
            };
        });
    },

    bindFilters() {
        document.querySelectorAll('[data-filter]').forEach((field) => {
            const update = async () => {
                const [group, key] = field.dataset.filter.split('.');
                await DataStore.update((state) => ({
                    ...state,
                    filters: {
                        ...state.filters,
                        [group]: {
                            ...state.filters[group],
                            [key]: field.value
                        }
                    }
                }));
                this.render();
            };

            field.addEventListener(field.tagName === 'INPUT' ? 'input' : 'change', update);
        });
    },

    bindServiceActions() {
        document.querySelectorAll('[data-edit-servico]').forEach((button) => {
            button.addEventListener('click', () => {
                this.openServicoModal(this.state.servicos.find((item) => item.id === button.dataset.editServico));
            });
        });

        document.querySelectorAll('[data-delete-servico]').forEach((button) => {
            button.addEventListener('click', async () => {
                await DataStore.update((state) => ({
                    ...state,
                    servicos: state.servicos.filter((item) => item.id !== button.dataset.deleteServico)
                }));
                this.renderServicosView();
            });
        });
    },

    bindEstoqueActions() {
        document.querySelectorAll('[data-edit-estoque]').forEach((button) => {
            button.addEventListener('click', () => {
                this.openEstoqueModal(this.state.estoque.find((item) => item.id === button.dataset.editEstoque));
            });
        });

        document.querySelectorAll('[data-delete-estoque]').forEach((button) => {
            button.addEventListener('click', async () => {
                const produto = this.state.estoque.find((item) => item.id === button.dataset.deleteEstoque);
                if (!window.confirm(`Deseja realmente excluir o produto "${produto?.nome || 'selecionado'}"?`)) return;
                await DataStore.update((state) => ({
                    ...state,
                    estoque: state.estoque.filter((item) => item.id !== button.dataset.deleteEstoque)
                }));
                this.renderEstoqueView();
            });
        });
    },

    bindClientActions() {
        document.querySelectorAll('[data-edit-cliente]').forEach((button) => {
            button.addEventListener('click', () => {
                this.openClienteModal(this.state.clientes.find((item) => item.id === button.dataset.editCliente));
            });
        });

        document.querySelectorAll('[data-delete-cliente]').forEach((button) => {
            button.addEventListener('click', async () => {
                const cliente = this.state.clientes.find((item) => item.id === button.dataset.deleteCliente);
                const confirmarExclusao = window.confirm(`Deseja realmente excluir o cliente ${cliente?.nome || 'selecionado'}?`);

                if (!confirmarExclusao) {
                    return;
                }

                await DataStore.update((state) => ({
                    ...state,
                    clientes: state.clientes.filter((item) => item.id !== button.dataset.deleteCliente)
                }));
                this.renderClientesView();
            });
        });
    },

    bindVehicleActions() {
        document.querySelectorAll('[data-edit-veiculo]').forEach((button) => {
            button.addEventListener('click', () => {
                this.openVeiculoModal(this.state.veiculos.find((item) => item.id === button.dataset.editVeiculo));
            });
        });
    },

    bindTargetLinks() {
        document.querySelectorAll('[data-target-view]').forEach((link) => {
            link.addEventListener('click', (event) => {
                event.preventDefault();
                this.navigate(event.currentTarget.dataset.targetView);
            });
        });
    },

    getFilteredClientes() {
        const filters = this.state.filters.clientes;
        const term = filters.busca.toLowerCase();
        let items = this.state.clientes.filter((cliente) => {
            const text = `${cliente.nome} ${cliente.telefone} ${cliente.email}`.toLowerCase();
            return (!term || text.includes(term)) && (filters.status === 'todos' || cliente.status === filters.status);
        });

        if (filters.ordem === 'nome') {
            items = items.sort((a, b) => a.nome.localeCompare(b.nome));
        }

        return items;
    },

    getFilteredVeiculos() {
        const filters = this.state.filters.veiculos;
        let items = this.state.veiculos.filter((veiculo) => filters.status === 'todos' || veiculo.status === filters.status);

        if (filters.ordem === 'placa') {
            items = items.sort((a, b) => a.placa.localeCompare(b.placa));
        }

        if (filters.ordem === 'marca/modelo') {
            items = items.sort((a, b) => `${a.marca} ${a.modelo}`.localeCompare(`${b.marca} ${b.modelo}`));
        }

        return items;
    },

    getFilteredServicos() {
        const filters = this.state.filters.servicos;
        const term = filters.busca.toLowerCase();

        return this.state.servicos.filter((servico) => {
            const text = `${servico.nome} ${servico.categoria} ${servico.descricao}`.toLowerCase();
            return (!term || text.includes(term)) && (filters.categoria === 'todos' || servico.categoria === filters.categoria);
        });
    },

    getFilteredOS() {
        const status = this.state.filters.os.status;
        const ordens = this.state.ordensServico.filter((ordem) => !this.isFinalizedStatus(ordem.status));

        if (status === 'todos') {
            return ordens;
        }

        return ordens.filter((ordem) => ordem.status === status);
    },

    getFinalizedOS() {
        return this.state.ordensServico.filter((ordem) => this.isFinalizedStatus(ordem.status));
    },

    cleanOrphanFinancialEntries(state) {
        return {
            ...state,
            financeiro: {
                ...state.financeiro,
                receitas: this.getFinanceReceitas(state)
            }
        };
    },

    getFinanceReceitas(state = this.state) {
        return (state.financeiro?.receitas || []).filter((receita) => !this.isOrphanOrderRevenue(receita, state.ordensServico || []));
    },

    isOrphanOrderRevenue(receita, ordens = this.state.ordensServico) {
        if (!this.isOrderRevenue(receita)) {
            return false;
        }

        return !ordens.some((ordem) => this.isRevenueLinkedToOrder(receita, ordem));
    },

    isOrderRevenue(receita) {
        const descricao = String(receita?.descricao || '');
        return Boolean(receita?.origemId && descricao.includes('OS-')) || /^Faturamento\s+OS-/i.test(descricao);
    },

    isRevenueLinkedToOrder(receita, ordem) {
        if (!receita || !ordem) {
            return false;
        }

        const descricao = String(receita.descricao || '');
        return receita.origemId === ordem.id || Boolean(ordem.numero && descricao.includes(ordem.numero));
    },

    isFinalizedStatus(status = '') {
        const normalized = String(status || '').toLowerCase();
        return normalized.includes('concl') || normalized.includes('final');
    },

    getDashboardMetrics() {
        const today = this.todayISO();
        const agendamentosHoje = this.state.agendamentos.filter((item) => item.data === today).length;
        const receitaPrevista = this.sumValues(this.getFinanceReceitas());
        const despesas = this.sumValues(this.state.financeiro.despesas);

        return {
            agendamentosHoje,
            ordensFinalizadas: this.getFinalizedOS().length,
            ordensAbertas: this.state.ordensServico.filter((ordem) => !this.isFinalizedStatus(ordem.status)).length,
            receitaPrevista,
            despesas,
            lucroEstimado: this.formatCurrency(receitaPrevista - despesas),
            faturamentoMensal: this.getMonthlyRevenue(),
            receitaMensal: this.formatCurrency(this.sumValues(this.getMonthlyRevenue()))
        };
    },

    getMonthlyRevenue() {
        const month = this.todayISO().slice(0, 7);
        return this.getFinanceReceitas().filter((item) => item.data?.startsWith(month));
    },

    getMonthlyExpenses() {
        const month = this.todayISO().slice(0, 7);
        return this.state.financeiro.despesas.filter((item) => item.data?.startsWith(month));
    },

    sumValues(items) {
        return items.reduce((total, item) => total + Number(item.valor || 0), 0);
    },

    renderStatCard(icon, title, value, badgeText, targetView = '') {
        const targetAttr = targetView ? `data-target-view="${targetView}"` : '';
        const clickableClass = targetView ? ' stat-card-link' : '';

        return `
            <div class="stat-card${clickableClass}" ${targetAttr}>
                <div class="stat-icon-wrapper"><i class='bx ${icon}'></i></div>
                <span class="stat-badge badge-neutral">${badgeText}</span>
                <div class="stat-title">${title}</div>
                <div class="stat-value">${value}</div>
            </div>
        `;
    },

    renderChart(receitas) {
        const receitasValidas = receitas
            .map((item) => ({ ...item, valor: Number(item.valor || 0) }))
            .filter((item) => item.valor > 0);

        if (!receitasValidas.length) {
            return `
                <div class="chart-empty-state">
                    <i class='bx bx-bar-chart-alt-2'></i>
                    <strong>Nenhum faturamento registrado ainda.</strong>
                    <span>Cadastre uma receita no Financeiro ou finalize uma OS para preencher este gráfico automaticamente.</span>
                </div>
            `;
        }

        const recentReceitas = receitasValidas.slice(-6);
        const maxValue = Math.max(...recentReceitas.map((item) => item.valor));
        const bars = recentReceitas.map((item, index) => {
            const height = Math.max((item.valor / maxValue) * 100, 12);
            const isActive = index === recentReceitas.length - 1 ? ' active' : '';

            return `
                <div class="chart-bar-column" title="${this.escapeHTML(item.descricao || 'Receita')}">
                    <span class="chart-value">${this.formatCompactCurrency(item.valor)}</span>
                    <div class="chart-bar${isActive}" style="height: ${height}%;"></div>
                    <span class="chart-label">${this.formatShortDate(item.data)}</span>
                </div>
            `;
        }).join('');

        return `<div class="chart-container">${bars}</div>`;
    },

    renderAgendaResumo() {
        const agenda = this.state.agendamentos
            .filter((item) => item.data === this.todayISO())
            .sort((a, b) => String(a.hora || '').localeCompare(String(b.hora || '')));

        if (!agenda.length) {
            return this.renderEmptyState('Nenhum agendamento para hoje.', 'Quando a empresa cadastrar atendimentos, eles aparecerão aqui.');
        }

        return `
            <div class="timeline">
                ${agenda.map((item, index) => `
                    <div class="timeline-item">
                        <div class="time">${this.escapeHTML(item.hora || '--:--')}</div>
                        <div class="timeline-content ${index === 0 ? 'active' : ''}">
                            <div class="timeline-title">${this.escapeHTML(item.servico || 'Serviço não informado')}</div>
                            <div class="timeline-subtitle">${this.escapeHTML(item.cliente || 'Cliente não informado')}</div>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    },

    renderEstoqueBaixo() {
        const itensBaixos = this.state.estoque.filter((item) => Number(item.qtdAtual || 0) <= Number(item.qtdMinima || 0));

        if (!itensBaixos.length) {
            return `
                ${this.renderEmptyState('Nenhum alerta de estoque.', 'Produtos cadastrados com quantidade mínima aparecerão aqui.')}
                <button class="btn-full" data-target-view="estoque">Cadastrar Itens</button>
            `;
        }

        return `
            <ul class="alert-list">
                ${itensBaixos.map((item) => `
                    <li class="alert-item">
                        <span>${this.escapeHTML(item.nome || 'Produto sem nome')}</span>
                        <span class="qty">${Number(item.qtdAtual || 0)} un.</span>
                    </li>
                `).join('')}
            </ul>
            <button class="btn-full" data-target-view="estoque">Ver Estoque</button>
        `;
    },

    renderTabelaAgendamentos() {
        if (!this.state.agendamentos.length) {
            return this.renderEmptyState('Nenhum agendamento cadastrado.', 'A tabela será preenchida automaticamente a partir dos registros da empresa.');
        }

        return `
            <div class="table-container">
                <table>
                    <thead>
                        <tr>
                            <th>Cliente</th>
                            <th>Veículo</th>
                            <th>Serviço</th>
                            <th>Situação</th>
                            <th class="text-right">Valor</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${this.state.agendamentos.slice(-5).map((item) => `
                            <tr>
                                <td class="client-name">${this.escapeHTML(item.cliente || 'Não informado')}</td>
                                <td class="vehicle-name">${this.escapeHTML(item.veiculo || 'Não informado')}</td>
                                <td class="service-name">${this.escapeHTML(item.servico || 'Não informado')}</td>
                                <td><span class="status ${this.getStatusClass(item.status)}">${this.escapeHTML(item.status || 'Agendado')}</span></td>
                                <td class="value">${this.formatCurrency(Number(item.valor || 0))}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    },

    renderEmptyState(title, description) {
        return `
            <div class="empty-state">
                <i class='bx bx-data'></i>
                <strong>${title}</strong>
                <span>${description}</span>
            </div>
        `;
    },

    renderOptions(options, selectedValue) {
        return options.map((option) => `
            <option value="${this.escapeHTML(option)}" ${option === selectedValue ? 'selected' : ''}>${this.capitalize(option)}</option>
        `).join('');
    },

    getVisibleDays() {
        const selected = new Date(`${this.state.selectedDate}T00:00:00`);

        if (this.state.agendaViewMode === 'dia') {
            return [this.dayInfo(selected)];
        }

        if (this.state.agendaViewMode === 'mês') {
            return Array.from({ length: 7 }, (_, index) => {
                const day = new Date(selected);
                day.setDate(1 + index);
                return this.dayInfo(day);
            });
        }

        const start = new Date(selected);
        const day = start.getDay();
        const diff = day === 0 ? -6 : 1 - day;
        start.setDate(start.getDate() + diff);

        return Array.from({ length: 7 }, (_, index) => {
            const current = new Date(start);
            current.setDate(start.getDate() + index);
            return this.dayInfo(current);
        });
    },

    dayInfo(date) {
        return {
            iso: this.toISODate(date),
            weekday: new Intl.DateTimeFormat('pt-BR', { weekday: 'short' }).format(date).replace('.', '').toUpperCase(),
            day: String(date.getDate()).padStart(2, '0')
        };
    },

    getClientVehicles(clienteId) {
        return this.state.veiculos.filter((veiculo) => veiculo.clienteId === clienteId);
    },

    getClienteName(clienteId) {
        if (clienteId === 'consumidor-final') {
            return 'Consumidor Final';
        }
        return this.state.clientes.find((cliente) => cliente.id === clienteId)?.nome || 'Não vinculado';
    },

    getVeiculoName(veiculoId) {
        const veiculo = this.state.veiculos.find((item) => item.id === veiculoId);
        return veiculo ? `${veiculo.placa} - ${veiculo.marca} ${veiculo.modelo}` : 'Não vinculado';
    },

    getServicoName(servicoId) {
        return this.state.servicos.find((item) => item.id === servicoId)?.nome || 'Não vinculado';
    },

    getAgendaEventClass(status = '') {
        const normalized = status.toLowerCase();

        if (normalized.includes('confirm')) return 'event-confirmado';
        if (normalized.includes('exec')) return 'event-execucao';
        if (normalized.includes('final')) return 'event-finalizado';
        if (normalized.includes('cancel')) return 'event-cancelado';
        return 'event-agendado';
    },

    getVehicleStatusClass(status = '') {
        if (status === 'em serviço') return 'v-status-servico';
        if (status === 'aguardando peças') return 'v-status-aguardando';
        return 'v-status-pronto';
    },

    getStatusClass(status = '') {
        const normalizedStatus = status.toLowerCase();
        if (normalizedStatus.includes('concl') || normalizedStatus.includes('final')) return 'concluido';
        if (normalizedStatus.includes('andamento') || normalizedStatus.includes('exec')) return 'em-andamento';
        if (normalizedStatus.includes('cancel')) return 'aguardando';
        return 'agendado';
    },

    createId(prefix) {
        return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    },

    todayISO() {
        return new Date().toISOString().slice(0, 10);
    },

    toISODate(date) {
        return date.toISOString().slice(0, 10);
    },

    formatMonthTitle(dateISO) {
        const date = new Date(`${dateISO}T00:00:00`);
        return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(date);
    },

    formatCurrency(value) {
        return new Intl.NumberFormat('pt-BR', {
            style: 'currency',
            currency: 'BRL'
        }).format(value);
    },

    formatCompactCurrency(value) {
        return new Intl.NumberFormat('pt-BR', {
            style: 'currency',
            currency: 'BRL',
            notation: 'compact',
            maximumFractionDigits: 1
        }).format(value);
    },

    formatShortDate(dateISO = '') {
        if (!dateISO) {
            return '--/--';
        }

        const date = new Date(`${dateISO}T00:00:00`);
        return new Intl.DateTimeFormat('pt-BR', {
            day: '2-digit',
            month: '2-digit'
        }).format(date);
    },

    capitalize(value = '') {
        return value.charAt(0).toUpperCase() + value.slice(1);
    },

    showToast(message) {
        window.alert(message);
    },

    escapeHTML(value) {
        return String(value ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#039;');
    }
};

document.addEventListener('DOMContentLoaded', () => {
    MicroSaaS.init();
});
