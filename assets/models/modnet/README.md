# MODNet (speaker cut-out for Studio Pop)

- `model.onnx`: MODNet portrait matting, ONNX export from https://huggingface.co/Xenova/modnet
  (`onnx/model.onnx`, 25,888,640 bytes, downloaded 15 Dec 2026).
- Original model: MODNet by Zhanghan Ke et al., https://github.com/ZHKKKe/MODNet, licence Apache-2.0.
- Input `input` [1, 3, H, W] RGB scaled to -1..1 (mean 0.5, std 0.5), H and W divisible by 32.
  Output `output` [1, 1, H, W], 0..1 (1 = person). Used by `lib/cutout.ts` at 384x672.
- Runs on the worker's CPU with onnxruntime-node (MIT). No AI service, no cost.
