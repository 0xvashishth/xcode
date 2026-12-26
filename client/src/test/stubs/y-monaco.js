/* Test double for y-monaco: mirrors the Y.Text into the (fake) model value and records bindings. */
export const __bindings = [];

export class MonacoBinding {
  constructor(ytext, model, editors, awareness) {
    this.ytext = ytext;
    this.model = model;
    this.editors = editors;
    this.awareness = awareness;
    this.destroyed = false;
    this.observer = () => {
      this.model.__collabValue = ytext.toString();
      this.model.__onRemoteChange?.(ytext.toString());
    };
    ytext.observe(this.observer);
    this.observer();
    __bindings.push(this);
  }
  destroy() {
    this.destroyed = true;
    this.ytext.unobserve(this.observer);
  }
}
