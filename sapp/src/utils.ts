export const Result = ( msg: string ) => { throw new Error( msg ) }

export const canvas: HTMLCanvasElement = document.querySelector("#glcanvas") 
?? Result( "failed to init canvas" );

// Initialize the GL context
export const gl: WebGL2RenderingContext = canvas.getContext("webgl2")
?? Result("Unable to initialize WebGL. Your browser or machine may not support it.");

export const program: WebGLProgram = gl.createProgram()
?? Result("Failed to init program")

export const cookTorrence: WebGLProgram = gl.createProgram()
?? Result("Failed to init program")

export const pass: WebGLProgram = gl.createProgram()
?? Result("Failed to init program")

export const accum: WebGLProgram = gl.createProgram()
?? Result("Failed to init program")

type LoadTexOptions = {
    level: number;
    internalFormat: WebGLRenderingContextBase[ "RGBA" ];
    width: number
    height: number 
    depth: number
    border: number 
    srcFormat: WebGLRenderingContextBase[ "RGBA" ];
    srcType: number 
  }
  
  function loadTexture(gl: WebGL2RenderingContext, 
    col: number[],
    url?: string,
    options: LoadTexOptions = {
     border: 0,
     height: canvas.height,
     width: canvas.width,
     depth: 2,
     internalFormat: gl.RGBA,
     level: 0,
     srcFormat: gl.RGBA,
     srcType: gl.UNSIGNED_BYTE
    }) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, texture);
  
    // Because images have to be downloaded over the internet
    // they might take a moment until they are ready.
    // Until then put a single pixel in the texture so we can
    // use it immediately. When the image has finished downloading
    // we'll update the texture with the contents of the image.
    // const level = 0;
    // const internalFormat = gl.RGBA;
    // const width = 1;
    // const height = 1;
    // const border = 0;
    // const srcFormat = gl.RGBA;
    // const srcType = gl.UNSIGNED_BYTE;
  
    const { depth, height, width } = options
  
    const pixel = new Uint8Array(new Array( width * height * depth ).fill( col ).flat());
  
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  
    gl.texImage3D(
    gl.TEXTURE_3D,
    0,                      // level
    gl.RGBA,                // internalFormat
    width,                  // width
    height,                 // height
    depth,
    0,                      // border
    gl.RGBA,                // srcFormat
    gl.UNSIGNED_BYTE,       // srcType
    pixel                   // pixel data
  );
  
  return texture;
  }
  
export function createFramebuffer(i: number, gl: WebGL2RenderingContext, width: number, height: number, col: number[]) {
    
    
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
  
    // const pixel = new Uint8Array(new Array( width * height ).fill( [ 255, 0,0 ,255 ] ).flat());
    
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,                      // level
      gl.RGBA16F,             // internalFormat or gl.RGBA
      width,                  // width
      height,                 // height
      0,                      // border
      gl.RGBA,                // srcFormat
      gl.HALF_FLOAT,          // srcType or gl.UNSIGNED_BYTE
      null                    // pixel data
    );
  
    let t = loadTexture( gl, [ 255, 0,0, 255 ] )
  
    let fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor( col[0], col[1], col[2], col[3] )
    gl.clear(gl.COLOR_BUFFER_BIT);
  
    return { 
      t,
      fbo, 
      texture,         
      attach (id: number) {
      gl.activeTexture(gl.TEXTURE0 + id);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      return id;
  } };
  }
  
  let lastUpdateTime = Date.now()
  
  function calcDeltaTime () {
    let now = Date.now();
    let dt = (now - lastUpdateTime) / 1000;
    dt = Math.min(dt, 0.016666);
    lastUpdateTime = now;
    return dt;
  }