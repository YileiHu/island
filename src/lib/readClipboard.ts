export async function readClipboard(includeHtml = false): Promise<DataTransfer> {
  const data = new DataTransfer();
  try {
    for (const item of await navigator.clipboard.read()) {
      const image = item.types.find((type) => type.startsWith("image/"));
      if (image) {
        const blob = await item.getType(image);
        const extension = image.slice("image/".length).split("+")[0];
        data.items.add(new File([blob], `clipboard.${extension}`, { type: image }));
      }
      if (includeHtml && item.types.includes("text/html")) data.setData("text/html", await (await item.getType("text/html")).text());
      if (item.types.includes("text/plain")) data.setData("text/plain", await (await item.getType("text/plain")).text());
    }
  } catch (error) {
    if (includeHtml) throw error;
    data.setData("text/plain", await navigator.clipboard.readText());
  }
  return data;
}
