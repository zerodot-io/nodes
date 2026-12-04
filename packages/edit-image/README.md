# @zerodot/edit-image

Change an image: get its size, resize, crop, rotate, blur, make it gray, or convert it to JPEG, PNG, WebP, or AVIF. Use it to prepare images before you upload or send them.

## Install

In zerodot, go to **System > Nodes** and install **Edit Image**.

Manual: install `@zerodot/edit-image` where the web app and the worker run, and add it to `ZERODOT_NODE_PACKAGES`.

## Nodes

### Edit Image (`file.edit_image`)

- **Get Information**: the width, height, format, and size of the image
- **Resize**: changes the size. **Fit** can be `Cover`, `Contain`, `Fill`, `Inside` (default), or `Outside`
- **Crop**: cuts out a part of the image
- **Rotate**: turns the image clockwise by **Degrees**
- **Blur**: blurs the image by **Blur Strength**
- **Grayscale**: makes the image black and white
- **Convert Format**: saves the image as JPEG, PNG, WebP, or AVIF

**Input and output.** The image is read from `binary.<Input Binary Field>` of the input (`data` by default). The new image is written to `binary.<Output Binary Field>` of the output (`data` by default). The output file has the name of the input file with the new extension, and it has the matching MIME type. The output contains only this binary. The JSON fields of the input are not kept.

**Get Information.** The output is JSON, with `width`, `height`, `format`, `hasAlpha`, and `size` (in bytes). This operation writes no binary.

**Invalid input.** If the binary data is not an image that the node can read, the run fails.

**Resize.** Set **Width**, **Height**, or both, in pixels. An empty value keeps the ratio of the image. At least one of them is needed. The maximum is 20000 pixels for each side.

**Crop.** Set **Width** and **Height**, both needed. **Left** and **Top** are the pixels from the left and top edges (default 0). The crop area must be inside the image. Otherwise the run fails with the size of the image. If the size cannot be read, the run fails with a message that says so.

**Rotate.** **Degrees** is from -360 to 360 (default 90, clockwise). The empty corners after a turn are transparent in formats with transparency. In a JPEG output they are black.

**Blur.** **Blur Strength** is from 0.3 to 1000 (default 5).

**Convert Format.** **Format** is required. `Keep` is not allowed for this operation, so the run fails with "Pick a format".

**Format and quality.** For the other operations, **Format** `Keep` (default) saves the image in the format of the input. You can also pick JPEG, PNG, WebP, or AVIF. **Quality** is from 1 to 100 (default 80). It applies to JPEG, WebP, and AVIF. PNG has no quality setting.

**Keep with other input formats.** With `Keep`, the output is JPEG, PNG, WebP, or AVIF when the input is one of these. An AVIF input stays AVIF, with the extension `.avif`, the type `image/avif`, and **Quality** applied. SVG and HEIF inputs (other than AVIF) give PNG with the extension `.png` and the type `image/png`. Pick a **Format** to choose the output yourself.

**Limits.** The package uses [sharp](https://sharp.pixelplumbing.com), which has native code. sharp loads on the first run of the node.

**Destructive operations.** None. The input binary is not changed. The output is a new binary.

**Triggers.** This package has no trigger.

## Credentials

This node has no credential.

## License

AGPL-3.0-only
