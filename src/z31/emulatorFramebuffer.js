// IWER renders to the default framebuffer (null). Three's node-renderer XR
// backend expects an actual WebGLFramebuffer. Simulation only: supply one and
// blit its two-eye output to the test canvas. Never installed for native XR.
export function installEmulatorFramebufferAdapter(){
  const Base=globalThis.XRWebGLLayer;let active=null;
  globalThis.XRWebGLLayer=class extends Base{
    constructor(session,gl,options){super(session,gl,options);this.gl=gl;this.fb=gl.createFramebuffer();this.color=gl.createTexture();this.depth=gl.createRenderbuffer();this.width=0;this.height=0;active=this;}
    get framebuffer(){
      const gl=this.gl,w=this.framebufferWidth,h=this.framebufferHeight;
      if(this.width!==w||this.height!==h){
        const draw=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),read=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),tex=gl.getParameter(gl.TEXTURE_BINDING_2D),rb=gl.getParameter(gl.RENDERBUFFER_BINDING);
        gl.bindTexture(gl.TEXTURE_2D,this.color);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.bindRenderbuffer(gl.RENDERBUFFER,this.depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h);
        gl.bindFramebuffer(gl.FRAMEBUFFER,this.fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.color,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,this.depth);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,draw);gl.bindFramebuffer(gl.READ_FRAMEBUFFER,read);gl.bindTexture(gl.TEXTURE_2D,tex);gl.bindRenderbuffer(gl.RENDERBUFFER,rb);this.width=w;this.height=h;
      }return this.fb;
    }
  };
  return()=>{if(!active)return;const gl=active.gl,draw=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING),read=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);gl.bindFramebuffer(gl.READ_FRAMEBUFFER,active.fb);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);gl.blitFramebuffer(0,0,active.width,active.height,0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.COLOR_BUFFER_BIT,gl.NEAREST);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,draw);gl.bindFramebuffer(gl.READ_FRAMEBUFFER,read);};
}
