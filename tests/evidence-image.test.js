// @vitest-environment jsdom
import {afterEach, expect, it, vi} from 'vitest';
import {prepareEvidencePhoto, isEvidencePhoto} from '../src/taskEvidence';
afterEach(()=>vi.restoreAllMocks());
it('rejects non-images and oversized input and checks encoded output',async()=>{
 await expect(prepareEvidencePhoto(new File(['x'],'a.txt',{type:'text/plain'}))).rejects.toThrow('invalid-photo');
 await expect(prepareEvidencePhoto(new File([new Uint8Array(8*1024*1024+1)],'a.jpg',{type:'image/jpeg'}))).rejects.toThrow('invalid-photo');
 expect(isEvidencePhoto('data:image/svg+xml;base64,YWJj')).toBe(false);expect(isEvidencePhoto('data:image/jpeg;base64,YWJj')).toBe(true);expect(isEvidencePhoto('data:image/jpeg;base64,'+'a'.repeat(80000))).toBe(false);
});
it('scales photos without cropping and frees their object URL',async()=>{
 const create=vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:test'); const revoke=vi.spyOn(URL,'revokeObjectURL').mockImplementation(()=>{});
 class FakeImage {naturalWidth=1200;naturalHeight=600;set src(_value){queueMicrotask(()=>this.onload());}}
 vi.stubGlobal('Image',FakeImage);
 const draw=vi.fn();vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({fillStyle:'',fillRect:vi.fn(),drawImage:draw});
 vi.spyOn(HTMLCanvasElement.prototype,'toBlob').mockImplementation(function(cb){expect(this.width).toBe(640);expect(this.height).toBe(320);cb(new Blob(['abc'],{type:'image/jpeg'}));});
 try {expect(await prepareEvidencePhoto(new File(['x'],'a.jpg',{type:'image/jpeg'}))).toBe('data:image/jpeg;base64,YWJj');expect(draw).toHaveBeenCalledWith(expect.anything(),0,0,640,320);expect(create).toHaveBeenCalled();expect(revoke).toHaveBeenCalledWith('blob:test');} finally {vi.unstubAllGlobals();}
});
