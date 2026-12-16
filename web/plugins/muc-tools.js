import { debugEnabled, trace, traceWarn } from './muc-tools-debug.js';
import { formFieldValue, formFields } from './muc-tools-form.js';

const PLUGIN_NAME = 'xmpp-lat-muc-tools';

converse.plugins.add(PLUGIN_NAME, {
  dependencies: ['converse-muc'],

  initialize() {
    const _converse = this._converse;
    const { api } = _converse;
    const { Strophe, stx } = converse.env;
    const requests = new Map();
    let requestHandler = null;

    Strophe.addNamespace('MUC_REQUEST', 'http://jabber.org/protocol/muc#request');

    const text = (es, en) => document.documentElement.lang === 'en' ? en : es;

    function mucDomain() {
      const configured = window.XMPP_CONFIG?.mucDomain || api.settings.get('muc_domain');
      if (configured) return configured;
      // The plugin initializes before anyone logs in, so there may be no session
      // yet. Callers must cope with an undefined domain instead of throwing.
      const bareJid = _converse.session?.get?.('bare_jid');
      if (!bareJid) return undefined;
      return `conference.${Strophe.getDomainFromJid(bareJid)}`;
    }

    function roomModel(jid) {
      return _converse.state?.chatboxes?.findWhere({ jid });
    }

    function chatElement(jid) {
      return Array.from(document.querySelectorAll('converse-chat, converse-muc-chat, converse-muc, .chatbox'))
        .find((element) => element.model?.get?.('jid') === jid);
    }

    function setButtonLabel(button, es, en) {
      button.textContent = text(es, en);
      button.setAttribute('aria-label', button.textContent);
    }

    function showMessage(message, type = 'info') {
      const notices = document.createElement('div');
      notices.className = `xmpp-lat-muc-notice alert alert-${type}`;
      notices.setAttribute('role', 'status');
      notices.textContent = message;
      document.body.append(notices);
      setTimeout(() => notices.remove(), 5000);
    }

    async function discoverRooms() {
      const result = await api.disco.items(mucDomain());
      return Array.from(result.querySelectorAll('item'))
        .map((item) => ({
          jid: item.getAttribute('jid'),
          name: item.getAttribute('name') || item.getAttribute('jid'),
        }))
        .filter((room) => room.jid)
        .sort((a, b) => a.name.localeCompare(b.name));
    }

    async function openDirectory() {
      const dialog = document.createElement('dialog');
      dialog.className = 'xmpp-lat-muc-dialog';
      dialog.setAttribute('aria-label', text('Directorio de canales', 'Channel directory'));

      const title = document.createElement('h2');
      title.textContent = text('Canales públicos', 'Public channels');
      dialog.append(title);

      const status = document.createElement('p');
      status.className = 'xmpp-lat-muc-dialog-status';
      status.textContent = text('Buscando canales…', 'Searching channels…');
      dialog.append(status);

      const list = document.createElement('ul');
      list.className = 'xmpp-lat-muc-list';
      dialog.append(list);

      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'btn btn-secondary';
      close.textContent = text('Cerrar', 'Close');
      close.addEventListener('click', () => dialog.close());
      dialog.append(close);

      dialog.addEventListener('close', () => dialog.remove());
      document.body.append(dialog);
      dialog.showModal();

      try {
        const rooms = await discoverRooms();
        list.replaceChildren();
        if (!rooms.length) {
          status.textContent = text('No hay canales públicos.', 'No public channels found.');
          return;
        }
        status.textContent = '';
        for (const room of rooms) {
          const item = document.createElement('li');
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'btn btn-primary';
          button.textContent = room.name;
          button.title = room.jid;
          button.addEventListener('click', async () => {
            await api.rooms.open(room.jid, { bring_to_foreground: true }, true);
            dialog.close();
          });
          item.append(button);
          const jid = document.createElement('small');
          jid.textContent = room.jid;
          item.append(jid);
          list.append(item);
        }
      } catch (err) {
        console.warn('MUC directory lookup failed', err?.message || err);
        status.textContent = text('No se pudo cargar el directorio.', 'Could not load the directory.');
      }
    }

    function addDirectoryControl() {
      const toggle = document.querySelector('#controlbox .open-rooms-toggle');
      const menu = toggle?.closest('.controlbox-section')?.querySelector('[class*="dropdown-menu"]');
      if (!menu || menu.querySelector('.xmpp-lat-muc-directory')) return;

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'dropdown-item xmpp-lat-muc-directory';
      setButtonLabel(button, 'Directorio de canales', 'Channel directory');
      button.addEventListener('click', (event) => {
        event.preventDefault();
        openDirectory();
      });
      const item = document.createElement('li');
      item.append(button);
      menu.append(item);
    }

    function requestVoice(roomJid) {
      const message = stx`
        <message to="${roomJid}" xmlns="jabber:client">
          <x xmlns="jabber:x:data" type="submit">
            <field var="FORM_TYPE" type="hidden">
              <value>${Strophe.NS.MUC_REQUEST}</value>
            </field>
            <field var="muc#role" type="list-single" label="Requested role">
              <value>participant</value>
            </field>
          </x>
        </message>`;
      api.send(message);
      trace('voice request sent', { roomJid, formType: Strophe.NS.MUC_REQUEST });
      showMessage(text('Solicitud de voz enviada.', 'Voice request sent.'));
    }

    function addVisitorRequestButton(chat) {
      const jid = chat?.get?.('jid');
      if (!jid || chat.get('type') !== 'chatroom') return;
      const role = chat.getOwnRole?.();
      const host = chatElement(jid)?.querySelector('.bottom-panel');
      if (!host) {
        traceWarn('visitor request button skipped: no .bottom-panel host', {
          jid,
          role,
        });
        return;
      }
      if (host.querySelector('.xmpp-lat-request-voice')) return;

      const existing = host.querySelector('.xmpp-lat-request-voice');
      if (role !== 'visitor') {
        existing?.remove();
        trace('visitor request button removed (role is not visitor)', { jid, role });
        return;
      }

      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'xmpp-lat-request-voice btn btn-primary';
      setButtonLabel(button, 'Solicitar voz', 'Request voice');
      button.addEventListener('click', () => requestVoice(jid));
      host.prepend(button);
      trace('visitor request button added', { jid, role });
    }

    function approveVoice(roomJid, jid, nick, bar) {
      const message = stx`
        <message to="${roomJid}" xmlns="jabber:client">
          <x xmlns="jabber:x:data" type="submit">
            <field var="FORM_TYPE">
              <value>${Strophe.NS.MUC_REQUEST}</value>
            </field>
            <field var="muc#role">
              <value>participant</value>
            </field>
            <field var="muc#jid">
              <value>${jid}</value>
            </field>
            <field var="muc#roomnick">
              <value>${nick}</value>
            </field>
            <field var="muc#request_allow">
              <value>true</value>
            </field>
          </x>
        </message>`;
      api.send(message);
      bar.remove();
      requests.delete(`${roomJid}\u0000${jid}`);
      showMessage(text('Solicitud aprobada.', 'Voice request approved.'));
    }

    function showVoiceRequest(stanza) {
      const form = stanza.getElementsByTagNameNS('jabber:x:data', 'x')[0];
      const fieldValue = (name) => formFieldValue(form, name);
      const formType = fieldValue('FORM_TYPE');
      if (formType !== Strophe.NS.MUC_REQUEST) {
        trace('voice-request ignored: not a muc#request form', {
          formType,
          from: stanza.getAttribute('from'),
        });
        return true;
      }

      const roomJid = Strophe.getBareJidFromJid(stanza.getAttribute('from'));
      const room = roomModel(roomJid);
      const ownRole = room?.getOwnRole?.();
      const ownAffiliation = room?.getOwnAffiliation?.();
      const ownOccupant = room?.getOwnOccupant?.();
      trace('voice-request form received', {
        roomJid,
        ownRole,
        ownAffiliation,
        hasOwnOccupant: Boolean(ownOccupant),
        ownOccupantId: ownOccupant?.get?.('occupant_id'),
        ownOccupantJid: ownOccupant?.get?.('jid'),
        ownOccupantRole: ownOccupant?.get?.('role'),
        roomOccupantId: room?.get?.('occupant_id'),
        sessionBareJid: _converse.session?.get?.('bare_jid'),
        fields: formFields(form).map((field) => ({
          var: field.getAttribute('var'),
          value: formFieldValue(form, field.getAttribute('var')),
          firstValueDescendant: field.getElementsByTagNameNS('jabber:x:data', 'value')[0]?.textContent,
        })),
      });

      if (!room) {
        traceWarn('voice-request dropped: no chatbox model for room', { roomJid });
        return true;
      }
      if (ownRole !== 'moderator') {
        traceWarn('voice-request dropped: own role is not moderator', { roomJid, ownRole });
        return true;
      }
      const jid = fieldValue('muc#jid');
      const nick = fieldValue('muc#roomnick')
        || Strophe.getResourceFromJid(jid);
      if (!jid || !nick) {
        traceWarn('voice-request dropped: missing muc#jid or muc#roomnick', { roomJid, jid, nick });
        return true;
      }
      const requestedRole = fieldValue('muc#role');
      if (requestedRole !== 'participant') {
        traceWarn('voice-request dropped: muc#role is not participant', { roomJid, requestedRole });
        return true;
      }

      const key = `${roomJid}\u0000${jid}`;
      const host = chatElement(roomJid);
      const chat = host?.querySelector('.bottom-panel');
      if (!chat) {
        traceWarn('voice-request dropped: no .bottom-panel host element', {
          roomJid,
          foundElement: Boolean(host),
          tagName: host?.tagName,
        });
        return true;
      }
      if (requests.has(key)) {
        trace('voice-request dropped: already shown', { roomJid, jid });
        return true;
      }
      requests.set(key, true);

      const bar = document.createElement('div');
      bar.className = 'xmpp-lat-voice-request alert alert-info';
      const label = document.createElement('span');
      label.textContent = text(`${nick} solicita voz`, `${nick} requests voice`);
      const grant = document.createElement('button');
      grant.type = 'button';
      grant.className = 'btn btn-sm btn-primary';
      setButtonLabel(grant, 'Permitir', 'Grant');
      grant.addEventListener('click', () => approveVoice(roomJid, jid, nick, bar));
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.className = 'btn btn-sm btn-secondary';
      setButtonLabel(dismiss, 'Omitir', 'Dismiss');
      dismiss.addEventListener('click', () => {
        bar.remove();
        requests.delete(key);
      });
      const actions = document.createElement('span');
      actions.className = 'xmpp-lat-voice-actions';
      actions.append(grant, dismiss);
      bar.append(label, actions);
      chat.prepend(bar);
      trace('voice-request bar rendered', { roomJid, jid, nick });
      return true;
    }

    api.listen.on('connected', () => {
      const connection = api.connection.get();
      if (requestHandler) connection.deleteHandler(requestHandler);
      requestHandler = connection.addHandler(
        (stanza) => showVoiceRequest.call(this, stanza),
        null,
        'message'
      );
      trace('raw message handler registered', { bareJid: _converse.session?.get?.('bare_jid') });
    });

    api.listen.on('message', ({ stanza }) => {
      if (!stanza) return;
      const form = stanza.getElementsByTagNameNS('jabber:x:data', 'x')[0];
      if (form) {
        trace('message event carried a data form', {
          from: stanza.getAttribute('from'),
          type: stanza.getAttribute('type'),
        });
      }
      showVoiceRequest(stanza);
    });

    api.listen.on('chatBoxViewInitialized', (view) => {
      addDirectoryControl();
      if (view?.model?.get?.('type') === 'chatroom') addVisitorRequestButton(view.model);
    });

    api.listen.on('clearSession', () => {
      requests.clear();
      requestHandler = null;
    });

    const observer = new MutationObserver(() => {
      addDirectoryControl();
      // The chatbox collection is not available until the session is initialized;
      // this observer fires for early DOM mutations too.
      const chatboxes = _converse.state?.chatboxes?.models;
      if (!chatboxes) return;
      for (const chat of chatboxes.filter((model) => model.get('type') === 'chatroom')) {
        addVisitorRequestButton(chat);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    trace('plugin initialized', () => ({
      bareJid: _converse.session?.get?.('bare_jid'),
      mucDomain: mucDomain(),
    }));

    // Debug-only handle for automated diagnostics. It is only attached when the
    // `muc_tools_debug` query parameter is present, so it is not part of the
    // normal page surface.
    if (debugEnabled()) {
      window.__mucToolsDebug = {
        openRoom: (jid) => api.rooms.open(jid, { bring_to_foreground: true }, true),
        roomState: () => Array.from(document.querySelectorAll('converse-muc')).map((el) => {
          const m = el.model;
          return {
            jid: m?.get?.('jid'),
            type: m?.get?.('type'),
            ownRole: m?.getOwnRole?.(),
            ownAffiliation: m?.getOwnAffiliation?.(),
            hasOwnOccupant: Boolean(m?.getOwnOccupant?.()),
            ownOccupantId: m?.getOwnOccupant?.()?.get?.('occupant_id'),
            ownOccupantJid: m?.getOwnOccupant?.()?.get?.('jid'),
            ownOccupantRole: m?.getOwnOccupant?.()?.get?.('role'),
            roomOccupantId: m?.get?.('occupant_id'),
            bottomPanel: Boolean(el.querySelector('.bottom-panel')),
            voiceBars: el.querySelectorAll('.xmpp-lat-voice-request').length,
          };
        }),
      };
    }
  },
});
