(function() {
  try {
    var _fetch = window.fetch;
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      enumerable: true,
      get: function() {
        return _fetch;
      },
      set: function(val) {
        _fetch = val;
      }
    });
  } catch (e) {
    try {
      if (window.Window && window.Window.prototype) {
        var _protoFetch = window.Window.prototype.fetch;
        Object.defineProperty(window.Window.prototype, 'fetch', {
          configurable: true,
          enumerable: true,
          get: function() {
            return _fetch || _protoFetch;
          },
          set: function(val) {
            _fetch = val;
          }
        });
      }
    } catch (e2) {}
  }
  window.addEventListener('error', function(e) {
    if (e && e.message && e.message.indexOf('fetch') !== -1 && e.message.indexOf('getter') !== -1) {
      e.stopImmediatePropagation();
      e.preventDefault();
      return true;
    }
  }, true);
})();
