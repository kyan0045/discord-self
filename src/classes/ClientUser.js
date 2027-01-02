const User = require("./User");

/**
 * Represents the authenticated client user
 */
class ClientUser extends User {
  /**
   * Set the user's presence/status
   * @param {object} presence - Presence data
   * @param {string} [presence.status] - Status: 'online', 'idle', 'dnd', 'invisible'
   * @param {Array} [presence.activities] - Array of activity objects
   * @param {boolean} [presence.afk] - Whether the user is AFK
   * @param {number} [presence.since] - Unix timestamp of when the status was set
   * @returns {void}
   */
  setPresence(presence = {}) {
    if (!this.client.ws || !this.client.ws.ready) {
      throw new Error("Client is not connected");
    }

    const data = presence && typeof presence === "object" ? presence : {};
    const presenceData = {
      status: data.status || "online",
      since: data.since || 0,
      activities: data.activities || [],
      afk: data.afk || false,
    };

    // Send presence update via WebSocket
    this.client.ws.send({
      op: 3,
      d: presenceData,
    });

    // Update client's stored presence
    this.client.options.presence = presenceData;
  }

  /**
   * Set the user's status (convenience method)
   * @param {string} status - Status: 'online', 'idle', 'dnd', 'invisible'
   * @returns {void}
   */
  setStatus(status) {
    const current = this.client.options.presence;
    this.setPresence({
      status: status,
      since: current?.since,
      activities: current?.activities,
      afk: current?.afk,
    });
  }

  /**
   * Set the user's activity
   * @param {object} activity - Activity data
   * @param {string} activity.name - Activity name
   * @param {string} [activity.type=0] - Activity type
   * @param {string} [activity.url] - Stream URL (for type 1)
   * @returns {void}
   */
  setActivity(activity) {
    const current = this.client.options.presence;
    const activities = activity ? [activity] : [];
    this.setPresence({
      status: current?.status,
      since: current?.since,
      activities: activities,
      afk: current?.afk,
    });
  }
}

module.exports = ClientUser;
