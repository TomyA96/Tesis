import { api } from './api';

interface Usuario {
    id: number;
    nombre: string;
    usuario: string;
}

interface LoginResponse {
    
    token: string;
    user: Usuario;
    
}

interface MeResponse {
    user: Usuario;
    permissions: string[];
    esAdministrador: boolean;
}

export function getMe() {
    return api.get<MeResponse>('/auth/me');
}

// Avisa al servidor que se cerró la sesión (para la auditoría); si falla, igual se cierra en el navegador
export function logout() {
    return api.post<{ ok: boolean }>('/auth/logout', {});
}

export function login(usuario: string, password: string) {
   
    return api.post<LoginResponse>('/auth/login', { usuario, password });
}
