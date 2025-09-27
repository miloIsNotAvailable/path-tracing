
export const loadShaders = ( gl: WebGLRenderingContext, program: WebGLProgram, fs: string, vs: string ) => {
    const fragShader = gl.createShader(gl.FRAGMENT_SHADER) as WebGLShader;
    gl.shaderSource(fragShader, fs);
    gl.compileShader(fragShader);

    const vertShader = gl.createShader(gl.VERTEX_SHADER) as WebGLShader;
    gl.shaderSource(vertShader, vs);
    gl.compileShader(vertShader);

    gl.attachShader(program, fragShader);
    gl.attachShader(program, vertShader);

    if (!gl.getShaderParameter(vertShader, gl.COMPILE_STATUS)) {
        // there was an error
        console.error(gl.getShaderInfoLog(vertShader));
    }

    if (!gl.getShaderParameter(fragShader, gl.COMPILE_STATUS)) {
        // there was an error
        console.error(gl.getShaderInfoLog(fragShader));
    }

    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const info = gl.getProgramInfoLog(program);
        throw `Could not compile WebGL program. \n\n${info}`;
    }
}