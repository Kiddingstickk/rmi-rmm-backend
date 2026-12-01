import Manager from '../../models/Manager.js';
import Company from '../../models/Company.js';

// Escape special regex characters so user input is treated as plain text.
const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const searchMentionManagers = async (req, res) => {
  try {
    const query = String(req.query.q || '').trim();

    if (query.length < 2) {
      return res.status(200).json({ results: [] });
    }

    if (query.length > 50) {
      return res.status(400).json({ message: 'Search query is too long' });
    }

    const regex = new RegExp(escapeRegex(query), 'i');

    const managers = await Manager.find({ name: regex })
      .select('_id name position company')
      .populate('company', '_id name')
      .limit(10)
      .lean();

    const results = managers.map((manager) => ({
      id: manager._id,
      name: manager.name,
      position: manager.position,
      company: manager.company
        ? {
            id: manager.company._id,
            name: manager.company.name
          }
        : null
    }));

    return res.status(200).json({ results });
  } catch (error) {
    console.error('Community manager mention search failed');
    return res.status(500).json({
      message: 'Unable to search managers'
    });
  }
};

export const searchMentionCompanies = async (req, res) => {
  try {
    const query = String(req.query.q || '').trim();

    if (query.length < 2) {
      return res.status(200).json({ results: [] });
    }

    if (query.length > 50) {
      return res.status(400).json({ message: 'Search query is too long' });
    }

    const regex = new RegExp(escapeRegex(query), 'i');

    const companies = await Company.find({ name: regex })
      .select('_id name')
      .sort({ name: 1 })
      .limit(10)
      .lean();

    const results = companies.map((company) => ({
      id: company._id,
      name: company.name
    }));

    return res.status(200).json({ results });
  } catch (error) {
    console.error('Community company mention search failed');
    return res.status(500).json({
      message: 'Unable to search companies'
    });
  }
};