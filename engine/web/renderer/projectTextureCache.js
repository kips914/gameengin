/** Asynchronous, bounded project textures. Only embedded validated data URIs are used. */
export class ProjectTextureCache {
  constructor(gl,{makeImage=()=>new Image(),onChange=()=>{},onError=()=>{}}={}) {
    this.gl=gl;this.makeImage=makeImage;this.onChange=onChange;this.onError=onError;this.entries=new Map();
  }
  prepare(assets) {
    const current=this.entries,next=new Map(),created=[];
    try { for(const asset of assets) {
      const spec=asset.gltfMaterial?.texture;if(!spec)continue;
      const key=JSON.stringify(spec),old=current.get(asset.id);
      if(old?.key===key)next.set(asset.id,old);
      else {
        const entry={key,spec,texture:null,disposed:false,state:'loading'};next.set(asset.id,entry);created.push(entry);
        this.start(entry,asset.id);
      }
    }} catch(error) {for(const entry of created)this.dispose(entry);throw error;}
    let done=false;
    return {
      commit:()=>{
        if(done || this.entries!==current) throw Error('Устаревшее обновление текстур');
        done=true;this.entries=next;
        for(const [id,entry] of current)if(next.get(id)!==entry)this.dispose(entry);
      },
      rollback:()=>{if(done)return;done=true;for(const entry of created)this.dispose(entry);}
    };
  }
  sync(assets) {const update=this.prepare(assets);try {update.commit();} catch(error) {update.rollback();throw error;}}
  start(entry,id) {
    const gl=this.gl, image=this.makeImage(),spec=entry.spec;
    const fail=()=>{if(entry.disposed)return;entry.state='error';this.onError(id);this.onChange();};
    image.onerror=fail;
    image.onload=()=>{
      if(entry.disposed)return;
      if(image.naturalWidth!==spec.width||image.naturalHeight!==spec.height || gl.isContextLost())return fail();
      const maxSize=gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if(!maxSize || spec.width>maxSize || spec.height>maxSize)return fail();
      const active=gl.getParameter(gl.ACTIVE_TEXTURE),flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL),premul=gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL),color=gl.getParameter(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL);
      gl.activeTexture(gl.TEXTURE1);const previous=gl.getParameter(gl.TEXTURE_BINDING_2D);let tex=null;
      try {
        tex=gl.createTexture();if(!tex)throw Error('Texture allocation failed');
        gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,spec.wrapS);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,spec.wrapT);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,spec.minFilter);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,spec.magFilter);
        if(spec.minFilter>=9984)gl.generateMipmap(gl.TEXTURE_2D);
        if(gl.getError()!==gl.NO_ERROR)throw Error('Texture upload failed');
        entry.texture=tex;entry.state='ready';
      } catch(err) {if(tex)gl.deleteTexture(tex);fail();}
      finally {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,premul);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,color);
        gl.bindTexture(gl.TEXTURE_2D,previous);gl.activeTexture(active);
      }
      if(entry.state==='ready')this.onChange();
    };
    image.src=spec.uri;
  }
  dispose(entry) {entry.disposed=true;if(entry.texture)this.gl.deleteTexture(entry.texture);}
  get(id) {const e=this.entries.get(id);return e?.state==='ready'?e.texture:null;}
  state(id) {return this.entries.get(id)?.state??null;}
  clear(){this.sync([]);}
}
