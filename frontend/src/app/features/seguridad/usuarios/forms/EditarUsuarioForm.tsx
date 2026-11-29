import Formulario from "../../../../ui/componentes/Formulario";
import Input from "../../../../ui/componentes/Input";
import Btn from "../../../../ui/componentes/Btn";
import Select from "../../../../ui/componentes/Select";
import { useState, type FormEvent } from "react";
import SelectorPerfiles from "../components/SelectorPerfiles";
import { MAX_CONTRASENA, validarNombreCompleto } from "../utils/usuarioForm";
import type { Perfil } from "../../../../services/perfilesService";
import { opcionesEstadoUsuario, updateUsuario, type EstadoUsuario, type Usuario , type UpdateUsuario} from "../../../../services/usuariosService";



type EditarUsuarioFormProps = {
    usuario: Usuario;
    perfiles: Perfil[];
    onCancel: () => void;
    onUpdated: () => void; 
}

type camposEditables = {
    password: boolean;
    estado: boolean; 
}

const EditarUsuarioForm = ({usuario, perfiles, onCancel, onUpdated}: EditarUsuarioFormProps) => {
    const [nombre, setNombre] = useState(usuario.nombre);
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [estado, setEstado] = useState<EstadoUsuario>(usuario.estado);
    const [error, setError] = useState("");
    // undefined = no se tocan los perfiles del usuario
    const [idPerfiles, setIdPerfiles] = useState<number[] | undefined>(undefined);
    const [camposEditables, setCamposEditables] = useState<camposEditables>({
        password: false,
        estado: false
    });
    const activarCampo = (campo: keyof camposEditables) => {
    setCamposEditables(prev => ({
      ...prev,
      [campo]: !prev[campo],
    }));
  };

  const onSubmit = async (e:FormEvent) => {
        e.preventDefault();
        setError("");

        const problemaNombre = validarNombreCompleto(nombre);
        if (problemaNombre) {
            setError(problemaNombre);
            return;
        }
        if (camposEditables.password && password !== confirmPassword) {
            setError("Las contraseñas no coinciden");
            return;
        }
        const newData: UpdateUsuario = {}

        if (nombre.trim() !== usuario.nombre) {
            newData.nombre = nombre.trim();
        }
        if (camposEditables.password && password) {
            newData.password = password;
        }
        if (camposEditables.estado) {
            newData.estado = estado;
        }
        if (idPerfiles !== undefined) {
            newData.idPerfiles = idPerfiles;
        }
        

        try {
            await updateUsuario(usuario.id, newData); 
            
            onUpdated();

        } catch (err) {
            setError(err instanceof Error ? err.message : "Error al modificar el usuario");
        }
    };
  
    return (
        <Formulario className="min-w-[min(24rem,calc(100vw-4rem))]" onSubmit={onSubmit} >
            {/* Aquí irían los campos del formulario */}
            <Input label="Usuario" 
                name="user" type="text" 
                value={usuario.usuario} disabled 
                className="bg-gray-200 cursor-not-allowed"
            />
            <Input label="Nombre"
                name="name"
                type="text"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
            />
            <SelectorPerfiles
                perfiles={perfiles}
                inicial={usuario.perfiles.map((p) => p.idPerfil)}
                seleccionados={idPerfiles}
                onChange={setIdPerfiles}
            />
            <div className="border border-gray-200 rounded-lg p-2 ">
                <div className="flex items-center justify-between   cursor-pointer hover:bg-gray-50"
                 onClick={() => activarCampo("password")}>
                    <h2 className="font-semibold ">Cambiar contraseña</h2>

                    <span className="text-sm">
                        {camposEditables.password ? "▲" : "▼"}
                    </span>
                </div>
                
                {camposEditables.password && (
                 <div className="flex flex-col gap-4" >
                    <Input label="Contraseña" 
                        name="password" 
                        type="password" 
                        maxLength={MAX_CONTRASENA}
                        placeholder="Introduzca la nueva contraseña" 
                        required={camposEditables.password} 
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                    <Input label="Confirmar Contraseña" 
                        name="confirmPassword" 
                        type="password" 
                        maxLength={MAX_CONTRASENA}
                        placeholder="Confirme la nueva contraseña" 
                        required={camposEditables.password} 
                        value={confirmPassword} 
                        onChange={(e) => setConfirmPassword(e.target.value)}
                    />
                </div>)}
            </div>
            
            <div className="border border-gray-200 rounded-lg p-2">
                <div className="flex items-center justify-between   cursor-pointer hover:bg-gray-50"
                onClick={() => activarCampo("estado")}>
                    <h2 className="font-semibold ">Cambiar estado</h2>
                    <span className="text-sm">{camposEditables.estado ? "▲" : "▼"}</span>
                </div>
                {camposEditables.estado && (
                    <Select label="Estado" name="estado" 
                        onChange={(e) => setEstado(e.target.value as EstadoUsuario)}
                        opciones={opcionesEstadoUsuario}
                        
                        value={estado}
                        
                    />)}
                    
            </div>
            {error && <p className="text-sm text-red-500">{error}</p>}
            <div className="grid grid-cols-2 gap-4 mt-4">
                <Btn type="submit">
                    Guardar Cambios
                </Btn>
                <Btn variant="cancel" type="button" onClick={onCancel} >
                    Cancelar
                </Btn>
            </div>
            
        </Formulario>
    );
};

export default EditarUsuarioForm;
