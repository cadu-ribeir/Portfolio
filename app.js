
const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const path = require('path');
const fs = require('fs');

const webRoutes = require('./src/routes/web');

// Carrega todo src/data/*.json (profile, site, experiencias, ...) como variáveis das views.
// O build.mjs faz exatamente o mesmo, então dev e site publicado usam os mesmos dados.
const dataDir = path.join(__dirname, 'src/data');
const data = {};
for (const file of fs.readdirSync(dataDir)) {
    if (file.endsWith('.json')) {
        data[path.basename(file, '.json')] = JSON.parse(
            fs.readFileSync(path.join(dataDir, file), 'utf-8')
        );
    }
}

const app = express();
const PORT = process.env.PORT || 3000;

// Configurações do EJS
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, './src/views'));

// Layouts
app.use(expressLayouts);
app.set('layout', 'layouts/main');

// Arquivos estáticos
app.use(express.static(path.join(__dirname, './src/public')));

// Middlewares
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Variáveis e helpers disponíveis em todas as views.
// No build estático (build.mjs) os mesmos helpers existem, mas geram caminhos relativos.
app.use((req, res, next) => {
    Object.assign(res.locals, data);
    res.locals.asset = (p) => '/' + p;      // asset('css/main.css') -> /css/main.css
    res.locals.url = (p = '') => '/' + p;   // url('projetos')      -> /projetos
    next();
});

// Rotas
app.use('/', webRoutes);

// Página não encontrada
app.use((req, res) => {
    res.status(404).send('Página não encontrada.');
});

// Inicialização
app.listen(PORT, () => {
    console.log(`Servidor rodando em http://localhost:${PORT}`);
});
