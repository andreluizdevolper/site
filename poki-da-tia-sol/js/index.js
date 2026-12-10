// Página inicial do site: manda cada pessoa para o lugar certo.
import { carregarContexto, AREAS } from './auth.js';
const contexto = await carregarContexto();
location.replace(contexto?.perfil?.ativo ? AREAS[contexto.papel] : 'login.html');
